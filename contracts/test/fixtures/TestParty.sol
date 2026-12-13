// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Local test recipient only: can reject ETH or attempt a payout callback.
contract TestParty {
    bool public acceptsETH;
    address private callbackTarget;
    bytes private callbackData;
    bool public callbackSucceeded;
    bytes public callbackResult;

    /// @dev Configure the recipient's behavior for a local test.
    function configure(bool accepts, address target, bytes calldata data) external {
        acceptsETH = accepts;
        callbackTarget = target;
        callbackData = data;
    }

    /// @dev Act as a contract buyer or seller and preserve the original revert data.
    function invoke(address target, bytes calldata data) external payable {
        (bool ok, bytes memory reason) = target.call{value: msg.value}(data);
        if (!ok) {
            assembly { revert(add(reason, 32), mload(reason)) }
        }
    }

    /// @dev Reject ETH by default, or record the result of a reentry attempt.
    receive() external payable {
        if (!acceptsETH) revert();
        if (callbackTarget != address(0)) {
            (callbackSucceeded, callbackResult) = callbackTarget.call(callbackData);
        }
    }
}
