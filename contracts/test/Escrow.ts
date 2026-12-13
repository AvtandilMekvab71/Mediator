import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import {
  BaseError, ContractFunctionRevertedError, decodeErrorResult, encodeFunctionData, getAddress, parseEther,
  parseEventLogs, zeroAddress,
  type Abi, type Address, type Hex, type WalletClient,
} from "viem";

const amount = parseEther("1");
const description = "Test parcel";
const states = ["Funded", "Delivered", "Disputed", "Completed", "Refunded"];

async function setup() {
  const connection = await network.create();
  const { viem } = connection;
  const [buyer, seller, arbiter, stranger] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const clock = await viem.getTestClient();
  // Only the in-process simulated chain is used; no external network is configured.
  const escrow = await viem.deployContract("Escrow", [arbiter.account.address]);
  return { connection, viem, buyer, seller, arbiter, stranger, publicClient, clock, escrow };
}

let f: Awaited<ReturnType<typeof setup>>;

async function balanceInvariant() {
  let unpaid = 0n;
  const count = await f.escrow.read.dealCount();
  for (let id = 1n; id <= count; id++) {
    const deal = await f.escrow.read.deals([id]);
    if (deal[5] < 3) unpaid += deal[2];
  }
  assert.equal(await f.publicClient.getBalance({ address: f.escrow.address }), unpaid);
  // In particular, no deals or all-final deals must leave a zero balance.
}

beforeEach(async () => { f = await setup(); });
afterEach(async () => {
  try { await balanceInvariant(); } finally { await f.connection.close(); }
});

async function now() { return (await f.publicClient.getBlock()).timestamp; }

async function jump(timestamp: bigint) {
  await f.clock.setNextBlockTimestamp({ timestamp });
  await f.clock.mine({ blocks: 1 });
}

async function send(
  caller: WalletClient, functionName: string, args: readonly unknown[], value = 0n,
) {
  const hash = await caller.writeContract({
    address: f.escrow.address, abi: f.escrow.abi as Abi,
    functionName, args, value, account: caller.account!, chain: caller.chain,
    // Avoid preflight estimation at an older timestamp when targeting a boundary.
    gas: 1_000_000n,
  });
  const receipt = await f.publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
  await balanceInvariant();
  return receipt;
}

async function fails(
  functionName: string, args: readonly unknown[], caller: WalletClient,
  errorName: string, value = 0n,
) {
  const countBefore = await f.escrow.read.dealCount();
  const dealsBefore = await Promise.all(
    Array.from({ length: Number(countBefore) }, (_, i) => f.escrow.read.deals([BigInt(i + 1)])),
  );
  await assert.rejects(
    f.publicClient.simulateContract({
      address: f.escrow.address, abi: f.escrow.abi as Abi,
      functionName, args, account: caller.account!.address, value,
    }),
    revertsWith(errorName),
  );
  assert.equal(await f.escrow.read.dealCount(), countBefore);
  for (let i = 0; i < dealsBefore.length; i++) {
    assert.deepEqual(await f.escrow.read.deals([BigInt(i + 1)]), dealsBefore[i]);
  }
  await balanceInvariant();
}

function revertsWith(errorName: string) {
  return (error: unknown) => {
    assert.ok(error instanceof BaseError);
    const cause = error.walk(e => e instanceof ContractFunctionRevertedError);
    assert.ok(cause instanceof ContractFunctionRevertedError);
    assert.equal(cause.data?.errorName, errorName);
    return true;
  };
}

async function create(text = description, value = amount, seller?: Address) {
  const delivery = (await now()) + 100n;
  const confirm = delivery + 100n;
  const id = (await f.escrow.read.dealCount()) + 1n;
  const receipt = await send(f.buyer, "createDeal", [
    seller ?? f.seller.account.address, text, delivery, confirm,
  ], value);
  return { id, delivery, confirm, receipt };
}

function event(receipt: Awaited<ReturnType<typeof send>>, name: string, args: object) {
  const logs = parseEventLogs({ abi: f.escrow.abi as Abi, logs: receipt.logs });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].eventName, name);
  assert.deepEqual(logs[0].args, args);
  const definition = f.escrow.abi.find(e => e.type === "event" && e.name === name);
  assert.ok(definition?.type === "event");
  assert.ok(definition.inputs.some(input => input.name === "dealId" && input.indexed));
}

async function prepare(status: number) {
  const deal = await create();
  if ([1, 2, 3].includes(status)) await send(f.seller, "markDelivered", [deal.id]);
  if (status === 2) await send(f.buyer, "openDispute", [deal.id]);
  if (status === 3) await send(f.buyer, "confirmReceipt", [deal.id]);
  if (status === 4) {
    await jump(deal.delivery);
    await send(f.buyer, "claimRefund", [deal.id]);
  }
  assert.equal((await f.escrow.read.deals([deal.id]))[5], status);
  return deal;
}

async function paid(
  recipient: Address, operation: () => ReturnType<typeof send>, expected = amount,
) {
  const before = await f.publicClient.getBalance({ address: recipient });
  const receipt = await operation();
  const tx = await f.publicClient.getTransaction({ hash: receipt.transactionHash });
  const gas = getAddress(tx.from) === getAddress(recipient)
    ? receipt.gasUsed * receipt.effectiveGasPrice : 0n;
  assert.equal(await f.publicClient.getBalance({ address: recipient }), before + expected - gas);
  return receipt;
}

describe("Successful lifecycle, events, and accounting", () => {
  it("creates funded, reports delivery, and confirms receipt with exact events and seller payment", async () => {
    const d = await create();
    assert.equal(await f.escrow.read.arbiter(), getAddress(f.arbiter.account.address));
    assert.deepEqual(await f.escrow.read.deals([d.id]), [
      getAddress(f.buyer.account.address), getAddress(f.seller.account.address), amount,
      d.delivery, d.confirm, 0, description,
    ]);
    event(d.receipt, "DealCreated", {
      dealId: d.id, buyer: getAddress(f.buyer.account.address),
      seller: getAddress(f.seller.account.address), amount,
      deliveryDeadline: d.delivery, confirmDeadline: d.confirm, description,
    });
    event(await send(f.seller, "markDelivered", [d.id]), "Delivered", { dealId: d.id });
    const receipt = await paid(f.seller.account.address, () => send(f.buyer, "confirmReceipt", [d.id]));
    event(receipt, "ReceiptConfirmed", { dealId: d.id });
    assert.equal((await f.escrow.read.deals([d.id]))[5], 3);
  });

  it("refunds missed delivery after the deadline, with exact event and buyer payment", async () => {
    const d = await create();
    await jump(d.delivery + 1n);
    event(await paid(f.buyer.account.address, () => send(f.buyer, "claimRefund", [d.id])),
      "Refunded", { dealId: d.id });
    assert.equal((await f.escrow.read.deals([d.id]))[5], 4);
  });

  it("lets a stranger release after confirmation expires and pays only the seller", async () => {
    const d = await prepare(1);
    await jump(d.confirm + 1n);
    event(await paid(f.seller.account.address, () => send(f.stranger, "release", [d.id])),
      "Released", { dealId: d.id });
    assert.equal((await f.escrow.read.deals([d.id]))[5], 3);
  });

  for (const payTheSeller of [true, false]) {
    it(`disputes and resolves to ${payTheSeller ? "seller" : "buyer"}, before or after deadlines`, async () => {
      const d = await prepare(1);
      event(await send(f.buyer, "openDispute", [d.id]), "DisputeOpened", { dealId: d.id });
      if (payTheSeller) await jump(d.confirm + 1n);
      const recipient = payTheSeller ? f.seller : f.buyer;
      event(await paid(recipient.account.address,
        () => send(f.arbiter, "resolveDispute", [d.id, payTheSeller])),
      "DisputeResolved", { dealId: d.id, payTheSeller });
      assert.equal((await f.escrow.read.deals([d.id]))[5], payTheSeller ? 3 : 4);
    });
  }

  it("blocks release while disputed even after confirmation expires", async () => {
    const d = await prepare(2);
    await fails("release", [d.id], f.stranger, "InvalidStatus");
    await jump(d.confirm + 1n);
    await fails("release", [d.id], f.stranger, "InvalidStatus");
  });

  it("tracks several independently funded deals through all five payout paths", async () => {
    const deals = [];
    for (let i = 0; i < 5; i++) deals.push(await create(description, amount * BigInt(i + 1)));
    for (const i of [0, 2, 3, 4]) await send(f.seller, "markDelivered", [deals[i].id]);
    for (const i of [3, 4]) await send(f.buyer, "openDispute", [deals[i].id]);
    await send(f.buyer, "confirmReceipt", [deals[0].id]);
    await send(f.arbiter, "resolveDispute", [deals[3].id, true]);
    await send(f.arbiter, "resolveDispute", [deals[4].id, false]);
    await jump(deals[4].confirm + 1n);
    await send(f.buyer, "claimRefund", [deals[1].id]);
    await send(f.stranger, "release", [deals[2].id]);
    assert.equal(await f.publicClient.getBalance({ address: f.escrow.address }), 0n);
  });
});

describe("Creation validation", () => {
  it("rejects a zero arbiter", async () => {
    await assert.rejects(f.viem.deployContract("Escrow", [zeroAddress]), /InvalidArbiter/);
  });

  const cases = [
    "zero amount", "zero seller", "seller is buyer", "arbiter is buyer", "arbiter is seller",
    "past delivery", "delivery is now", "equal deadlines", "reversed deadlines",
    "281 ASCII bytes", "282 UTF-8 bytes",
  ];
  for (const name of cases) {
    it(`rejects ${name}`, async () => {
      const t = await now();
      let caller = f.buyer;
      let seller = f.seller.account.address;
      let text = description, value = amount, delivery = t + 100n, confirm = t + 200n;
      let error = "InvalidDeadlines";
      if (name === "zero amount") { value = 0n; error = "ZeroAmount"; }
      if (name === "zero seller") { seller = zeroAddress; error = "InvalidSeller"; }
      if (name === "seller is buyer") { seller = f.buyer.account.address; error = "InvalidSeller"; }
      if (name === "arbiter is buyer") { caller = f.arbiter; error = "ArbiterIsParty"; }
      if (name === "arbiter is seller") { seller = f.arbiter.account.address; error = "ArbiterIsParty"; }
      if (name === "past delivery") delivery = t - 1n;
      if (name === "delivery is now") delivery = t;
      if (name === "equal deadlines") confirm = delivery;
      if (name === "reversed deadlines") confirm = delivery - 1n;
      if (name === "281 ASCII bytes") { text = "a".repeat(281); error = "DescriptionTooLong"; }
      if (name === "282 UTF-8 bytes") { text = "€".repeat(94); error = "DescriptionTooLong"; }
      await fails("createDeal", [seller, text, delivery, confirm], caller, error, value);
    });
  }

  for (const text of ["", "a".repeat(280), "€".repeat(93) + "a"]) {
    it(`accepts a ${Buffer.byteLength(text)}-byte description (${text.startsWith("€") ? "UTF-8" : "ASCII"})`, async () => {
      const d = await create(text);
      assert.equal((await f.escrow.read.deals([d.id]))[6], text);
    });
  }
});

const actions = [
  { name: "markDelivered", state: 0, role: "seller" },
  { name: "claimRefund", state: 0, role: "buyer" },
  { name: "confirmReceipt", state: 1, role: "buyer" },
  { name: "openDispute", state: 1, role: "buyer" },
  { name: "release", state: 1, role: "stranger" },
  { name: "resolveDispute", state: 2, role: "arbiter" },
] as const;

describe("Caller permissions and nonexistent deals", () => {
  for (const action of actions) {
    if (action.name !== "release") {
      for (const role of ["buyer", "seller", "arbiter", "stranger"] as const) {
        if (role === action.role) continue;
        it(`rejects ${role} calling ${action.name}`, async () => {
          const d = await prepare(action.state);
          await fails(action.name, action.name === "resolveDispute" ? [d.id, true] : [d.id],
            f[role], "Unauthorized");
        });
      }
    }
    for (const id of [0n, 999n]) {
      it(`rejects ${action.name} on nonexistent deal ${id}`, async () => {
        await fails(action.name, action.name === "resolveDispute" ? [id, true] : [id],
          f[action.role], "DealNotFound");
      });
    }
  }
});

describe("Every forbidden starting state", () => {
  for (const action of actions) {
    for (let status = 0; status < 5; status++) {
      if (status === action.state) continue;
      for (const decision of action.name === "resolveDispute" ? [true, false] : [true]) {
        it(`rejects ${action.name}${action.name === "resolveDispute" ? `(${decision})` : ""} from ${states[status]}`, async () => {
          const d = await prepare(status);
          await fails(action.name, action.name === "resolveDispute" ? [d.id, decision] : [d.id],
            f[action.role], "InvalidStatus");
        });
      }
    }
  }
});

describe("Strict deadlines and exact boundaries", () => {
  it("rejects early refund and early release", async () => {
    const d = await create();
    await fails("claimRefund", [d.id], f.buyer, "TooEarly");
    await send(f.seller, "markDelivered", [d.id]);
    await fails("release", [d.id], f.stranger, "TooEarly");
  });

  for (const offset of [0n, 1n]) {
    it(`rejects delivery at deliveryDeadline + ${offset}`, async () => {
      const d = await create();
      await jump(d.delivery + offset);
      await fails("markDelivered", [d.id], f.seller, "TooLate");
    });
    for (const name of ["confirmReceipt", "openDispute"]) {
      it(`rejects ${name} at confirmDeadline + ${offset}`, async () => {
        const d = await prepare(1);
        await jump(d.confirm + offset);
        await fails(name, [d.id], f.buyer, "TooLate");
      });
    }
  }

  for (const name of ["markDelivered", "confirmReceipt", "openDispute"]) {
    it(`accepts ${name} one second before its deadline`, async () => {
      const d = await prepare(name === "markDelivered" ? 0 : 1);
      const timestamp = (name === "markDelivered" ? d.delivery : d.confirm) - 1n;
      await f.clock.setNextBlockTimestamp({ timestamp });
      const receipt = await send(name === "markDelivered" ? f.seller : f.buyer, name, [d.id]);
      assert.equal((await f.publicClient.getBlock({ blockHash: receipt.blockHash })).timestamp, timestamp);
    });
  }

  for (const name of ["claimRefund", "release"]) {
    it(`accepts ${name} exactly at its deadline`, async () => {
      const d = await prepare(name === "claimRefund" ? 0 : 1);
      const timestamp = name === "claimRefund" ? d.delivery : d.confirm;
      await f.clock.setNextBlockTimestamp({ timestamp });
      const receipt = await send(name === "claimRefund" ? f.buyer : f.stranger, name, [d.id]);
      assert.equal((await f.publicClient.getBlock({ blockHash: receipt.blockHash })).timestamp, timestamp);
    });
  }
});

describe("No second payout through any route", () => {
  for (const path of ["confirmReceipt", "claimRefund", "release", "resolveSeller", "resolveBuyer"]) {
    it(`blocks every payout route after ${path}`, async () => {
      const d = await prepare(path === "claimRefund" ? 0 : path.startsWith("resolve") ? 2 : 1);
      if (path === "claimRefund") await jump(d.delivery);
      if (path === "release") await jump(d.confirm);
      if (path.startsWith("resolve")) await send(f.arbiter, "resolveDispute", [d.id, path === "resolveSeller"]);
      else await send(path === "release" ? f.stranger : f.buyer, path, [d.id]);
      for (const name of ["claimRefund", "confirmReceipt", "release", "resolveDispute"]) {
        for (const decision of name === "resolveDispute" ? [true, false] : [true]) {
          await fails(name, name === "resolveDispute" ? [d.id, decision] : [d.id],
            name === "resolveDispute" ? f.arbiter : name === "release" ? f.stranger : f.buyer,
            "InvalidStatus");
        }
      }
    });
  }
});

describe("ETH transfer safety", () => {
  for (const path of ["confirmReceipt", "claimRefund", "release", "resolveSeller", "resolveBuyer"]) {
    it(`rolls back ${path} when ETH is rejected and can retry successfully`, async () => {
      const party = await f.viem.deployContract("TestParty");
      const buyerRejects = path === "claimRefund" || path === "resolveBuyer";
      const delivery = (await now()) + 100n;
      const confirm = delivery + 100n;
      const id = 1n;
      const encode = (functionName: string, args: readonly unknown[]) => encodeFunctionData({
        abi: f.escrow.abi as Abi, functionName, args,
      });
      const invoke = async (data: Hex, value = 0n) => {
        const hash = await party.write.invoke([f.escrow.address, data], { value });
        const receipt = await f.publicClient.waitForTransactionReceipt({ hash });
        assert.equal(receipt.status, "success");
        await balanceInvariant();
      };

      if (buyerRejects) {
        await invoke(encode("createDeal", [f.seller.account.address, description, delivery, confirm]), amount);
      } else {
        await send(f.buyer, "createDeal", [party.address, description, delivery, confirm], amount);
      }
      if (path !== "claimRefund") {
        if (buyerRejects) await send(f.seller, "markDelivered", [id]);
        else await invoke(encode("markDelivered", [id]));
      }
      if (path.startsWith("resolve")) {
        if (buyerRejects) await invoke(encode("openDispute", [id]));
        else await send(f.buyer, "openDispute", [id]);
      }
      if (path === "claimRefund") await jump(delivery);
      if (path === "release") await jump(confirm);

      const name = path.startsWith("resolve") ? "resolveDispute" : path;
      const args = path.startsWith("resolve") ? [id, path === "resolveSeller"] : [id];
      const caller = path.startsWith("resolve") ? f.arbiter : path === "release" ? f.stranger : f.buyer;
      const stateBefore = await f.escrow.read.deals([id]);
      if (path === "claimRefund") {
        await assert.rejects(f.publicClient.simulateContract({
          address: party.address, abi: party.abi, functionName: "invoke",
          args: [f.escrow.address, encode(name, args)], account: f.buyer.account.address,
        }), error => {
          // The wrapper ABI doesn't contain Escrow's error; decode the bubbled bytes.
          assert.ok(error instanceof BaseError);
          const cause = error.walk(e => e instanceof ContractFunctionRevertedError);
          assert.ok(cause instanceof ContractFunctionRevertedError);
          assert.ok(cause.raw);
          assert.equal(decodeErrorResult({ abi: f.escrow.abi, data: cause.raw }).errorName, "TransferFailed");
          return true;
        });
      } else {
        await fails(name, args, caller, "TransferFailed");
      }
      assert.deepEqual(await f.escrow.read.deals([id]), stateBefore);
      assert.equal(await f.publicClient.getBalance({ address: party.address }), 0n);
      await balanceInvariant();

      await party.write.configure([true, zeroAddress, "0x"]);
      if (path === "claimRefund") await invoke(encode(name, args));
      else await send(caller, name, args);
      assert.equal(await f.publicClient.getBalance({ address: party.address }), amount);
      assert.equal((await f.escrow.read.deals([id]))[5], buyerRejects ? 4 : 3);
    });
  }

  it("rejects a recipient callback trying to release the same deal twice", async () => {
    const party = await f.viem.deployContract("TestParty");
    const d = await create(description, amount, party.address);
    await party.write.invoke([f.escrow.address, encodeFunctionData({
      abi: f.escrow.abi, functionName: "markDelivered", args: [d.id],
    })]);
    await party.write.configure([true, f.escrow.address, encodeFunctionData({
      abi: f.escrow.abi, functionName: "release", args: [d.id],
    })]);
    await jump(d.confirm);
    await send(f.stranger, "release", [d.id]);
    assert.equal(await party.read.callbackSucceeded(), false);
    assert.equal(decodeErrorResult({ abi: f.escrow.abi, data: await party.read.callbackResult() }).errorName,
      "InvalidStatus");
    assert.equal(await f.publicClient.getBalance({ address: party.address }), amount);
    assert.equal((await f.escrow.read.deals([d.id]))[5], 3);
  });

  for (const action of actions) {
    it(`rejects ETH sent to nonpayable ${action.name}`, async () => {
      const d = await prepare(action.state);
      const before = await f.escrow.read.deals([d.id]);
      await assert.rejects(f.publicClient.call({
        to: f.escrow.address, account: f[action.role].account.address, value: 1n,
        data: encodeFunctionData({ abi: f.escrow.abi as Abi, functionName: action.name,
          args: action.name === "resolveDispute" ? [d.id, true] : [d.id] }),
      }));
      assert.deepEqual(await f.escrow.read.deals([d.id]), before);
    });
  }

  for (const data of ["0x", "0x12345678"] as const) {
    it(`rejects direct ETH with ${data === "0x" ? "empty calldata" : "unknown selector"}`, async () => {
      await assert.rejects(f.publicClient.call({
        to: f.escrow.address, account: f.buyer.account.address, value: 1n, data,
      }));
    });
  }
});
