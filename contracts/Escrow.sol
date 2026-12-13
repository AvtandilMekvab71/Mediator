// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Mediator escrow for many independently funded deals
/// @notice Intended for Sepolia test ETH only. Delivery is reported, not verified.
contract Escrow {
    enum Status { Funded, Delivered, Disputed, Completed, Refunded }

    struct Deal {
        address buyer;
        address seller;
        uint256 amount;
        uint256 deliveryDeadline;
        uint256 confirmDeadline;
        Status status;
        string description;
    }

    uint256 public dealCount;
    mapping(uint256 => Deal) public deals;
    address public immutable arbiter;

    error InvalidArbiter();
    error ZeroAmount();
    error InvalidSeller();
    error ArbiterIsParty();
    error DescriptionTooLong();
    error InvalidDeadlines();
    error DealNotFound();
    error Unauthorized();
    error InvalidStatus();
    error TooEarly();
    error TooLate();
    error TransferFailed();

    event DealCreated(
        uint256 indexed dealId,
        address indexed buyer,
        address indexed seller,
        uint256 amount,
        uint256 deliveryDeadline,
        uint256 confirmDeadline,
        string description
    );
    event Delivered(uint256 indexed dealId);
    event ReceiptConfirmed(uint256 indexed dealId);
    event DisputeOpened(uint256 indexed dealId);
    event Released(uint256 indexed dealId);
    event Refunded(uint256 indexed dealId);
    event DisputeResolved(uint256 indexed dealId, bool payTheSeller);

    /// @notice Fix the arbiter for every deal for the lifetime of this contract.
    /// @param arbiterAddress Address allowed to resolve disputes.
    constructor(address arbiterAddress) {
        // A zero address could never resolve a dispute.
        if (arbiterAddress == address(0)) revert InvalidArbiter();
        arbiter = arbiterAddress;
    }

    /// @notice Create and fully fund a deal in one transaction.
    /// @param seller Address that will deliver and receive payment.
    /// @param description Agreed description of at most 280 UTF-8 bytes.
    /// @param deliveryDeadline Last boundary for marking delivery (Unix seconds).
    /// @param confirmDeadline Boundary for buyer confirmation and dispute (Unix seconds).
    /// @return dealId The new deal's ID; IDs start at one.
    function createDeal(
        address seller,
        string calldata description,
        uint256 deliveryDeadline,
        uint256 confirmDeadline
    ) external payable returns (uint256 dealId) {
        // Every deal must hold a positive payment.
        if (msg.value == 0) revert ZeroAmount();
        // Payment needs a real counterparty different from the buyer.
        if (seller == address(0) || seller == msg.sender) revert InvalidSeller();
        // The dispute resolver must be independent of both deal parties.
        if (msg.sender == arbiter || seller == arbiter) revert ArbiterIsParty();
        // Bound stored UTF-8 data by bytes, rather than displayed characters.
        if (bytes(description).length > 280) revert DescriptionTooLong();
        // Both windows must be ordered and delivery must still be possible.
        if (block.timestamp >= deliveryDeadline || deliveryDeadline >= confirmDeadline) {
            revert InvalidDeadlines();
        }

        dealId = ++dealCount;
        deals[dealId] = Deal({
            buyer: msg.sender,
            seller: seller,
            amount: msg.value,
            deliveryDeadline: deliveryDeadline,
            confirmDeadline: confirmDeadline,
            status: Status.Funded,
            description: description
        });
        emit DealCreated(
            dealId, msg.sender, seller, msg.value,
            deliveryDeadline, confirmDeadline, description
        );
    }

    /// @notice Let the seller report delivery strictly before the delivery deadline.
    /// @param dealId ID of the funded deal.
    function markDelivered(uint256 dealId) external {
        Deal storage deal = _getDeal(dealId);
        // Only this deal's seller may report delivery.
        if (msg.sender != deal.seller) revert Unauthorized();
        // Delivery can only advance a funded deal once.
        if (deal.status != Status.Funded) revert InvalidStatus();
        // The deadline itself already belongs to the refund window.
        if (block.timestamp >= deal.deliveryDeadline) revert TooLate();
        deal.status = Status.Delivered;
        emit Delivered(dealId);
    }

    /// @notice Refund the buyer at or after missed delivery, if delivery was not marked.
    /// @param dealId ID of the undelivered deal.
    function claimRefund(uint256 dealId) external {
        Deal storage deal = _getDeal(dealId);
        // Only the buyer may request the missed-delivery refund.
        if (msg.sender != deal.buyer) revert Unauthorized();
        // Delivered, disputed, and settled deals cannot take this refund path.
        if (deal.status != Status.Funded) revert InvalidStatus();
        // Give the seller the entire delivery window.
        if (block.timestamp < deal.deliveryDeadline) revert TooEarly();
        deal.status = Status.Refunded;
        emit Refunded(dealId);
        _sendETH(deal.buyer, deal.amount);
    }

    /// @notice Let the buyer confirm receipt and pay the seller before confirmation expires.
    /// @param dealId ID of the delivered deal.
    function confirmReceipt(uint256 dealId) external {
        Deal storage deal = _getDeal(dealId);
        // Only the buyer may accept delivery.
        if (msg.sender != deal.buyer) revert Unauthorized();
        // Acceptance requires reported delivery and cannot pay a settled deal again.
        if (deal.status != Status.Delivered) revert InvalidStatus();
        // At the boundary, payment must use the public release path instead.
        if (block.timestamp >= deal.confirmDeadline) revert TooLate();
        deal.status = Status.Completed;
        emit ReceiptConfirmed(dealId);
        _sendETH(deal.seller, deal.amount);
    }

    /// @notice Let the buyer block automatic release by disputing reported delivery.
    /// @param dealId ID of the delivered deal.
    function openDispute(uint256 dealId) external {
        Deal storage deal = _getDeal(dealId);
        // Only the buyer may contest the delivery.
        if (msg.sender != deal.buyer) revert Unauthorized();
        // Only delivered, unsettled deals may enter arbitration.
        if (deal.status != Status.Delivered) revert InvalidStatus();
        // A dispute must arrive before the public release window begins.
        if (block.timestamp >= deal.confirmDeadline) revert TooLate();
        deal.status = Status.Disputed;
        emit DisputeOpened(dealId);
    }

    /// @notice Allow anyone to pay the seller after the buyer's confirmation window ends.
    /// @param dealId ID of the delivered, undisputed deal.
    function release(uint256 dealId) external {
        Deal storage deal = _getDeal(dealId);
        // This excludes disputes, missed deliveries, and repeat payouts.
        if (deal.status != Status.Delivered) revert InvalidStatus();
        // The buyer keeps the full confirmation and dispute window.
        if (block.timestamp < deal.confirmDeadline) revert TooEarly();
        deal.status = Status.Completed;
        emit Released(dealId);
        _sendETH(deal.seller, deal.amount);
    }

    /// @notice Let the fixed arbiter settle a dispute with one full payment.
    /// @param dealId ID of the disputed deal.
    /// @param payTheSeller True pays the seller; false refunds the buyer.
    function resolveDispute(uint256 dealId, bool payTheSeller) external {
        Deal storage deal = _getDeal(dealId);
        // The same immutable arbiter handles every deal.
        if (msg.sender != arbiter) revert Unauthorized();
        // Arbitration only applies to open disputes and cannot pay twice.
        if (deal.status != Status.Disputed) revert InvalidStatus();
        deal.status = payTheSeller ? Status.Completed : Status.Refunded;
        emit DisputeResolved(dealId, payTheSeller);
        _sendETH(payTheSeller ? deal.seller : deal.buyer, deal.amount);
    }

    /// @dev Retrieve an existing deal; zero is reserved and never assigned.
    /// @param dealId ID to look up.
    /// @return deal Storage reference to the existing deal.
    function _getDeal(uint256 dealId) private view returns (Deal storage deal) {
        // Missing mapping entries look Funded by default, so reject nonexistent IDs.
        if (dealId == 0 || dealId > dealCount) revert DealNotFound();
        return deals[dealId];
    }

    /// @dev Send ETH only after the caller has set a final status and emitted its event.
    /// @param recipient Buyer or seller receiving the entire deal amount.
    /// @param amount Amount of wei to send.
    function _sendETH(address recipient, uint256 amount) private {
        (bool success, ) = payable(recipient).call{value: amount}("");
        // Revert the whole transaction, including status and events, if payment fails.
        if (!success) revert TransferFailed();
    }
}
