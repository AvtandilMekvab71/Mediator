# Mediator deal lifecycle

Mediator is an escrow safe for small online deals. This specification describes the behavior implemented in `contracts/Escrow.sol`. Use Sepolia test ETH only, never real money or private keys. Automated tests use a local simulated chain.

## Roles

- **Buyer:** creates the deal, locks the agreed funds, confirms receipt, requests an eligible refund, or opens a dispute.
- **Seller:** delivers the goods or service and marks the deal delivered.
- **Arbiter:** one immutable address set in the contract constructor and used for every deal; resolves a dispute by paying the seller or refunding the buyer.
- **Anyone:** may trigger payment to the seller after the confirmation deadline when the buyer remains silent.

The buyer, seller, amount, short description string, and deadlines belong to one deal and must be fixed when it is created. The arbiter is fixed for the whole contract.

The constructor rejects a zero-address arbiter. For every deal, the seller must be nonzero and different from the buyer; neither party may be the arbiter. The description may be empty but must be at most 280 UTF-8 bytes (not necessarily 280 characters).

## States and transitions

The normal path is `Funded -> Delivered -> Completed`.

| Current state | Action | Who may call | Condition | Result |
| --- | --- | --- | --- | --- |
| No deal | createDeal(seller, description, deliveryDeadline, confirmDeadline) (payable) | Buyer | Nonzero seller different from buyer; neither party is arbiter; description <= 280 bytes; now < deliveryDeadline < confirmDeadline; msg.value > 0 | Funded; creation and funding happen in one transaction |
| Funded | Mark delivered | Seller | Before deliveryDeadline | Delivered |
| Funded | Claim refund | Buyer | At or after deliveryDeadline, if delivery was not marked | Refunded; buyer receives the funds |
| Delivered | Confirm receipt | Buyer | Before confirmDeadline | Completed; seller receives the funds |
| Delivered | Open dispute | Buyer | Before confirmDeadline | Disputed; automatic release is blocked |
| Delivered | release() | Anyone | At or after confirmDeadline, if no dispute was opened | Completed; seller receives the funds |
| Disputed | Resolve: pay seller | Arbiter only | Deal is disputed | Completed; seller receives the funds |
| Disputed | Resolve: refund buyer | Arbiter only | Deal is disputed | Refunded; buyer receives the funds |

Completed and Refunded are final states. Funds can be paid out only once. Actions outside their listed role, state, or deadline must fail. Creating a deal locks funds immediately: the amount is msg.value and must be greater than zero. There is no separate funding step or Created state.

## Two deadlines

- **deliveryDeadline:** the seller must mark the funded deal delivered strictly before this time. Otherwise, at or after this time, the buyer can claim a refund.
- **confirmDeadline:** after delivery is marked, the buyer may confirm receipt or open a dispute strictly before this time. If the buyer remains silent, anyone can call `release()` at or after this time to pay the seller.

For this initial design, both are absolute timestamps agreed at creation: `now < deliveryDeadline < confirmDeadline`. This gives the buyer a confirmation window even if the seller marks delivery just before the delivery deadline. The confirmation deadline does not reset when delivery is marked.

A dispute pauses the normal payment path. Passing confirmDeadline cannot release a disputed deal; only the arbiter can resolve it. The arbiter chooses the entire payment to the seller or the entire refund to the buyer; split payments are outside this foundation.

## Known limitations

- If the arbiter never resolves a dispute, the funds stay locked (roadmap: arbiter timeout / jury).
- The contract cannot verify physical delivery.
- The seller must check the deal terms in the app before delivering.

## Roadmap

- Replace the single arbiter with a decentralized jury.
- Support stablecoin payments.
- Add notifications for delivery, confirmation deadlines, and disputes.
