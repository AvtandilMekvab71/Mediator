**run npm test inside contracts/**

# Automated Escrow tests

Use Node.js 24 LTS (validated with 24.21.0). On a fresh checkout, run `npm ci` inside `contracts/` once, then `npm test`. On Windows PowerShell with script execution disabled, use `npm.cmd ci` and `npm.cmd test`. Run `npm run typecheck` separately to check TypeScript.

The standalone `contracts/package.json` pins Hardhat **3.25.0**, the npm `latest` stable version selected on 2026-12-14, with the Node.js test runner and viem plugins. It pins the local npm compiler to **solc 0.8.24**, with optimizer disabled and Shanghai EVM output. Configuration follows the [Hardhat configuration reference](https://hardhat.org/docs/reference/configuration) and [TypeScript/viem testing guide](https://hardhat.org/docs/guides/testing/using-viem).

`npm test` compiles `Escrow.sol` and `test/fixtures/TestParty.sol` explicitly, then runs `hardhat test nodejs --no-compile`. Explicit source files keep Hardhat from scanning `node_modules`, which shares the directory with the existing Remix contract. The compiler comes from the pinned local package, so compilation needs no separate compiler download. `npm run compile` is also available. Generated artifacts, cache, and installed dependencies are ignored by `contracts/.gitignore`.

All fixtures exist only on fresh in-process simulated chains. There are no external network configurations, RPC URLs, private keys, network deployments, or frontend dependency changes. Tests advance the simulated block time without waiting in real time. Expected failures use simulated contract calls and check custom error names; successful actions send local simulated transactions. The recipient callback test also executes a failed nested call during a successful payout transaction.

## What each test group proves

| Group | Tests | What it proves in plain English |
| --- | --- | --- |
| Successful lifecycle, events, and accounting | 7 | Creation locks the payment; delivery, confirmation, refund, release by a stranger, and both arbitration outcomes work. Each of the seven events has the exact expected arguments and an indexed deal ID. Recipients get the full amount, allowing for gas when the recipient also sends the transaction. Several deals can settle independently through all five payout routes. |
| Creation validation | 15 | Invalid parties, zero funding, bad deadline order, and oversized descriptions are rejected. The arbiter cannot trade in its own escrow. Empty descriptions and exactly 280 bytes work; multibyte UTF-8 examples verify that the limit counts bytes. The constructor rejects a zero arbiter. |
| Caller permissions and nonexistent deals | 27 | Every restricted action rejects each other role. Every lifecycle function rejects ID zero and an unassigned positive ID. Release is public, so its stranger caller succeeds in the lifecycle group. |
| Every forbidden starting state | 28 | Each action rejects every state outside its permitted starting state, with both arbitration choices covered. A deal cannot skip steps or leave a final state. |
| Strict deadlines and exact boundaries | 12 | Refund and release reject early calls. Delivery, confirmation, and dispute reject calls at and after their deadline. Actions succeed one second before their deadline where allowed; refund and release succeed exactly at their deadline, with the transaction block timestamp checked. |
| No second payout through any route | 5 | After each of the five payout paths succeeds, all payout methods reject another payment, including either arbitration choice. |
| ETH transfer safety | 14 | Each payout rolls back when a recipient refuses ETH and succeeds on retry after the recipient accepts it. A recipient callback cannot collect twice. Nonpayable functions and direct ETH transfers reject attached ETH. The configurable recipient contract is a local test fixture. |

After every successful Escrow transaction, expected rejection, and test scenario, the suite checks that the contract's ETH balance equals the sum of the amounts of all Funded, Delivered, and Disputed deals. If there are no unpaid deals, that sum and the balance must be zero. Failed-call checks also verify stored deal data and the counter remain unchanged.

## SPEC self-review

The initial row-by-row review was reported before edits. The original eight transition rows matched the contract. The creation row and surrounding documentation had omissions that are now explicit:

| SPEC row | Contract comparison |
| --- | --- |
| No deal -> Funded | `createDeal` creates and funds atomically with `msg.value`. The row now also lists the existing zero-seller and seller-equals-buyer restrictions, plus the new independent-arbiter and 280-byte checks. |
| Funded -> Delivered | Only the seller, strictly before deliveryDeadline. Matched. |
| Funded -> Refunded | Only the buyer, at or after deliveryDeadline, only if still Funded; buyer gets all funds. Matched. |
| Delivered -> Completed by confirmation | Only the buyer, strictly before confirmDeadline; seller gets all funds. Matched. |
| Delivered -> Disputed | Only the buyer, strictly before confirmDeadline; no payment. Matched. |
| Delivered -> Completed by release | Anyone, at or after confirmDeadline; seller gets all funds. Matched. |
| Disputed -> Completed | Only the immutable arbiter, with `true`, with no time restriction; seller gets all funds. Matched. |
| Disputed -> Refunded | Only the immutable arbiter, with `false`, with no time restriction; buyer gets all funds. Matched. |

Other small documentation discrepancies reported before correction: the SPEC introduction said the contract was unimplemented; the SPEC omitted the existing zero-arbiter constructor check; and the prior manual notes allowed an arbiter party and unlimited descriptions. Settlement logic, deadlines, payout recipients, and event behavior remain unchanged.

## Validation results

On 2026-12-14, `npm test` completed with **108 passed, 0 failed**, and `npm run typecheck` passed. Compilation used **solc 0.8.24**, with no compiler warnings or errors.

Earlier setup failures were explained before fixes: scanning the root source directory reached dependency Solidity files (no tests executed); an import-only entry file produced no Escrow artifact (**0 passed, 94 failed**, all in setup); and the combined test command still scanned dependency Solidity tests (no tests executed). Explicit compilation and selection of the Node.js runner fixed these setup issues. The core suite then passed **94/94** before the 14 transfer-safety tests were added.

## Assumptions

- "Do not deploy anything" permits disposable in-process test fixtures required to execute contract tests. Nothing is deployed to an external network or persistent node.
- UTF-8 byte length is the description limit; an empty description remains valid.
- The arbiter is nonzero and distinct from both parties; the constructor's existing zero-address rejection remains in place.
- Deadlines are absolute block timestamps in seconds; a dispute can be resolved immediately or after either deadline, with no arbitration timeout.
- Balance accounting assumes ETH enters through normal deal creation. Forced ETH sent by another contract or test balance manipulation is outside these scenarios.
- Automated tests validate on-chain behavior; physical delivery and whether the arbiter makes a fair decision remain outside the contract.

# Optional Remix quick sanity check

For a quick check, run the happy path below with one funded deal. The rest of the retained checklist supports more detailed manual exploration.

Use only Remix's JavaScript VM (called Remix VM in newer interfaces) with its disposable accounts and simulated ETH. Do not select an injected wallet, connect to a live network, or deploy to Sepolia for this checklist. No real ETH or private keys are needed.

The Remix checklist is optional and has not been executed as part of Task 3. The automated results above are from Hardhat's local simulator.

## Setup and deadlines

1. Paste `contracts/Escrow.sol` into a Remix workspace and compile with Solidity **0.8.24**, EVM target **Shanghai**. These settings also work for the optional helper below.
2. Open Deploy & Run, select the JavaScript/Remix VM, and identify four accounts: buyer **B**, seller **S**, arbiter **A**, and unrelated caller **X**. Keep these addresses handy.
3. Deploy `Escrow` with A's address as `arbiterAddress`. Check `arbiter()` returns A and `dealCount()` is zero. Try a separate deployment with `0x0000000000000000000000000000000000000000`: it must fail with `InvalidArbiter`.
4. For each fresh deal, switch to B, set transaction Value to **1 ether** (simulated ETH), and call `createDeal(S, "Test parcel", D, C)`. Use absolute Unix timestamps in **seconds**, not milliseconds. The browser console expression `Math.floor(Date.now() / 1000)` gives current wall-clock seconds. Use `D = now + 60` and `C = now + 120`, or `D = now + 120` and `C = now + 240` for more time.
5. Treat the VM's latest block timestamp as authoritative. In Remix's terminal, `web3.eth.getBlock('latest').then(console.log)` can show it when the terminal's web3 helper is available. After VM time manipulation, base new deadlines on the VM timestamp rather than the wall clock.
6. Wait until the relevant deadline, then submit the transaction that mines the next block. Some VM versions advance time differently; inspect the resulting block timestamp if a transaction unexpectedly succeeds or fails. Recreate a deal with fresh deadlines if setup used up its window. Do not assume the wall clock proves an exact timestamp boundary.
7. Note the returned ID or the `DealCreated` log. IDs start at 1 and increase only on successful creation. Read `deals(id)` and check buyer, seller, amount = `1000000000000000000` wei, D, C, status **0**, and description. Each new deal increases the contract balance by 1 simulated ETH; there is no separate funding transaction.
8. Set Value back to **0** before calling any other function: all other functions are nonpayable. Record balances before each payout. The recipient receives the entire amount, but a recipient who also submits the transaction pays gas, so their net balance increase can be less than 1 ETH.

Status numbers in Remix: `0 Funded`, `1 Delivered`, `2 Disputed`, `3 Completed`, `4 Refunded`. Use separate fresh deals for the scenarios below. Keep other deals' locked funds in mind when checking the total contract balance.

## Successful paths

### 1. Happy path

1. B creates and funds a deal.
2. Before D, S calls `markDelivered(id)`: status becomes 1 and `Delivered(id)` is logged; no ETH leaves.
3. Before C, B calls `confirmReceipt(id)`: status becomes 3, S receives 1 ETH, and `ReceiptConfirmed(id)` is logged.
4. Confirm all subsequent attempts to pay or refund this deal fail and balances stay unchanged apart from caller gas.

### 2. Refund after missed delivery

1. B creates and funds a fresh deal; S does not mark delivery.
2. Before D, B's `claimRefund(id)` must fail with `TooEarly`.
3. Wait until D or later. S's `markDelivered(id)` must fail with `TooLate`.
4. B calls `claimRefund(id)`: status becomes 4, B receives the amount, and `Refunded(id)` is logged.
5. Repeat `claimRefund(id)` and try all other lifecycle actions: none may change the deal or pay it again. This refund also remains available after C if the deal is still Funded.

### 3. Release after a silent buyer

1. B creates a fresh deal; S marks delivery before D.
2. Before C, X calls `release(id)`: it must fail with `TooEarly`.
3. B does nothing. Wait until C or later.
4. B's `confirmReceipt(id)` and `openDispute(id)` must each fail with `TooLate`.
5. X calls `release(id)`: status becomes 3, S receives the amount, and `Released(id)` is logged. The caller receives nothing. Anyone, including B, S, or A, can trigger this payment.
6. A second `release(id)` must fail with `InvalidStatus` and cannot pay again.

### 4. Dispute resolved to seller

1. B creates a fresh deal; S marks delivery before D; B calls `openDispute(id)` before C.
2. Check status 2 and `DisputeOpened(id)`; the funds remain in escrow.
3. Before C, B's `confirmReceipt(id)` fails with `InvalidStatus`. At or after C, X's `release(id)` still fails with `InvalidStatus`. Passing deadlines never unlocks a dispute.
4. As A, call `resolveDispute(id, true)`: status becomes 3, S receives the whole amount, and `DisputeResolved(id, true)` is logged.
5. Repeat resolution, including with `false`: both must fail with `InvalidStatus`. Try release and refund too: no second payout.

### 5. Dispute resolved to buyer

1. Repeat creation, timely delivery, and timely dispute on another fresh deal.
2. As A, call `resolveDispute(id, false)`, even before C: there is no arbitration waiting period.
3. Check status 4, full refund to B, and `DisputeResolved(id, false)`.
4. Repeat resolution with either boolean and try refund, confirmation, and release: no second payout.

An arbitration refund emits `DisputeResolved(id, false)`; the missed-delivery refund emits `Refunded(id)`. Each successful state-changing action has its own event.

## Creation failures

Try each with otherwise valid inputs. Every call must revert, leave `dealCount` unchanged, lock no funds, and produce no lasting event (gas may still be spent).

| Input | Expected error |
| --- | --- |
| Value = 0 | `ZeroAmount` |
| Zero-address seller | `InvalidSeller` |
| Seller = B, the creating caller | `InvalidSeller` |
| Buyer is A, the arbiter | `ArbiterIsParty` |
| Seller is A, the arbiter | `ArbiterIsParty` |
| Description longer than 280 UTF-8 bytes | `DescriptionTooLong` |
| D in the past | `InvalidDeadlines` |
| D equal to the transaction's block timestamp | `InvalidDeadlines` |
| C = D | `InvalidDeadlines` |
| C < D | `InvalidDeadlines` |

An empty description and exactly 280 UTF-8 bytes are allowed; 281 bytes must fail. Multibyte characters can use more than one byte each. Different deals may use the same buyer, seller, and description. X may create its own deal, in which case X is its buyer. A cannot be the buyer or seller of any deal.

## Caller, time, and state failures

Use valid existing IDs and the indicated starting state so an earlier check does not mask the check under test. For every failure verify that status, amount, contract balance, and recipient balance are unchanged, apart from gas paid by the caller. A revert removes any events from that attempted transaction.

| Call | Starting state | Must fail |
| --- | --- | --- |
| `markDelivered` | Funded | B, A, or X calls (`Unauthorized`); S calls at/after D (`TooLate`) |
| `claimRefund` | Funded | S, A, or X calls (`Unauthorized`); B calls before D (`TooEarly`) |
| `confirmReceipt` | Delivered | S, A, or X calls (`Unauthorized`); B calls at/after C (`TooLate`) |
| `openDispute` | Delivered | S, A, or X calls (`Unauthorized`); B calls at/after C (`TooLate`) |
| `release` | Delivered | Any caller before C (`TooEarly`); there is no wrong-caller restriction |
| `resolveDispute` | Disputed | B, S, or X calls, for both boolean choices (`Unauthorized`); there is no deadline restriction |

Check every wrong starting state below using the authorized caller (any caller for release). Each must produce `InvalidStatus`, regardless of timing:

| Function | All forbidden starting states |
| --- | --- |
| `markDelivered` | Delivered, Disputed, Completed, Refunded |
| `claimRefund` | Delivered, Disputed, Completed, Refunded |
| `confirmReceipt` | Funded, Disputed, Completed, Refunded |
| `openDispute` | Funded, Disputed, Completed, Refunded |
| `release` | Funded, Disputed, Completed, Refunded |
| `resolveDispute` (both boolean choices) | Funded, Delivered, Completed, Refunded |

Also check:

1. Call each of the six lifecycle functions with ID `0` and with `dealCount + 1`; all must fail with `DealNotFound`. The public mapping getter itself returns default data for missing IDs; that does not represent a real Funded deal.
2. Send nonzero Value with each lifecycle function: nonpayable calls must revert before the body runs. Sending ETH directly with empty calldata or an unknown function selector must also revert because there is no receive/fallback function.
3. Create two deals and settle only one. Verify the second deal's status and locked amount remain unchanged, then settle it independently.
4. For the exact boundary, use a VM timestamp control if your Remix version provides one and inspect the transaction block timestamp: at D, delivery fails and refund succeeds; at C, confirmation/dispute fail and release succeeds. Waiting manually verifies the at-or-after side but cannot reliably hit the exact second. If the VM cannot set the next block timestamp, record exact-boundary execution as untested and inspect the contract's `>=` / `<` comparisons directly.

## Failed ETH transfer and rollback

This optional helper exercises `TransferFailed` without a wallet or a real network. Paste it into a separate Remix file, compile with the same settings, and deploy in the same JavaScript VM. Its `receive` function deliberately refuses payment.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract RejectingParty {
    function invoke(address target, bytes calldata data) external payable {
        (bool ok, bytes memory reason) = target.call{value: msg.value}(data);
        if (!ok) {
            assembly { revert(add(reason, 32), mload(reason)) }
        }
    }

    receive() external payable { revert(); }
}
```

1. Use the helper's address as seller in a fresh funded deal. Before D, encode `markDelivered(id)` calldata (for example with Remix's ABI encoder, or `web3.eth.abi.encodeFunctionCall({name: 'markDelivered', type: 'function', inputs: [{name: 'dealId', type: 'uint256'}]}, ['ID'])` in its terminal, replacing `ID`). Call the helper's `invoke(escrowAddress, encodedData)` with Value 0. Escrow sees the helper as seller.
2. As B, confirm before C. Payment must fail with `TransferFailed`; status stays Delivered, the amount remains escrowed, and no confirmation event persists. After C, release must also fail and roll back. On a separate such deal, dispute and resolve to the rejecting seller; it must roll back to Disputed.
3. To test a rejecting buyer, encode `createDeal(S, description, D, C)` with input types `address,string,uint256,uint256` and invoke it through the helper with Value 1 ether. The helper becomes buyer. Let D pass and invoke `claimRefund(id)` through the helper; it must fail with `TransferFailed` and stay Funded. On a separate helper-buyer deal, S marks delivery, the helper invokes `openDispute`, and A resolves with `false`; it must fail and stay Disputed.
4. These failures intentionally leave simulated funds locked because the recipient refuses ETH. Use ordinary VM accounts for the successful-path tests. A failed transfer must never consume the deal's ability to be settled later if the recipient subsequently accepts payment.

For a code review, verify that every payout sets a final status before the external call. A callback attempting to settle that same deal again encounters a final status and reverts. There are no loops, owner withdrawals, upgrade controls, or selfdestruct paths.
