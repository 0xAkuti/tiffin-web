// SPDX-License-Identifier: Apache-2.0
// ERC-20 tokens on the ethpq page: amounts in a token's units, what a token call does, tokens a transaction
// moved, and what a token is, from a chain that answers as one would.
import { describe, expect, it } from "vitest";
import { calldata, encodeList, parseType } from "../src/lib/tiffin/abi";
import { hex } from "../src/lib/tiffin/bytes";
import { formatUnits, moved, parseUnits, plainUnits, readToken, tokenCall, transfer, UNLIMITED } from "../src/lib/tiffin/erc20";
import { Chain, toHex } from "../src/lib/tiffin/ethpq";

const ME = "0x37E4217190B8D6Bf0F6294cE2bd1cC2dE0bBb08A";
const BEEF = "0x000000000000000000000000000000000000bEEF";
const USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const pad = (a: string) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

describe("amounts", () => {
  it("reads decimals for the token", () => {
    expect(parseUnits("1.5", 6)).toBe(1_500_000n);
    expect(parseUnits("44.640586", 6)).toBe(44_640_586n);
    expect(parseUnits(".5", 18)).toBe(5n * 10n ** 17n);
    expect(parseUnits("1,000", 0)).toBe(1000n);
    for (const bad of ["", ".", "abc", "-1", "1e3", "0.0000001"]) expect(() => parseUnits(bad, 6)).toThrow();
    expect(() => parseUnits("1.5", 0)).toThrow(/whole/);
  });

  it("shows them rounded down, grouped", () => {
    expect(formatUnits(44_640_586n, 6)).toBe("44.640586");
    expect(formatUnits(1_234_567_000_000n, 6)).toBe("1,234,567");
    expect(formatUnits(1_234_567_891_234_567_891n, 18, 4)).toBe("1.2345");
    expect(formatUnits(5n, 0)).toBe("5");
    expect(plainUnits(1_234_567_891_234n, 6)).toBe("1234567.891234");
  });
});

describe("token calls", () => {
  it("makes and reads transfers and approvals", () => {
    const t = transfer(USDC, BEEF, 5_000_000n);
    expect(t.to).toBe(USDC);
    expect(toHex(t.data).slice(0, 10)).toBe("0xa9059cbb");
    expect(tokenCall(t.data)).toEqual({ kind: "transfer", to: BEEF, amount: 5_000_000n });
    expect(tokenCall(calldata("approve(address,uint256)", [BEEF, (1n << 256n) - 1n]))).toEqual({ kind: "approve", spender: BEEF, amount: (1n << 256n) - 1n });
    expect((1n << 256n) - 1n >= UNLIMITED).toBe(true);
    expect(tokenCall(calldata("transferFrom(address,address,uint256)", [ME, BEEF, 7n]))).toEqual({ kind: "transferFrom", from: ME, to: BEEF, amount: 7n });
    expect(tokenCall(calldata("deposit()", []))).toBeNull();
  });

  it("finds the tokens a transaction moved for the account", () => {
    const logs = [
      { address: USDC.toLowerCase(), topics: [TRANSFER, pad(BEEF), pad(ME)], data: "0x" },
      // someone else's
      { address: BEEF, topics: [TRANSFER, pad(BEEF), pad(BEEF)], data: "0x" },
      // an NFT's, with its id indexed
      { address: "0x" + "12".repeat(20), topics: [TRANSFER, pad(ME), pad(BEEF), pad("0x01")], data: "0x" },
    ];
    expect(moved(logs, ME)).toEqual([USDC]);
  });
});

describe("what a token is", () => {
  const word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
  const str = (s: string) => toHex(encodeList([parseType("string")], [s]));
  /** A chain whose contracts answer by selector. */
  const chain = (answers: Record<string, string>, code = true) =>
    new Chain({
      async request({ method, params = [] }) {
        if (method === "eth_getCode") return code ? "0x60" : "0x";
        if (method !== "eth_call") throw new Error(method);
        const sel = (params[0] as { data: string }).data.slice(0, 10);
        if (!(sel in answers)) throw new Error("execution reverted");
        return answers[sel];
      },
    });
  const sel = (sig: string) => toHex(calldata(sig, sig.includes("address") ? [BEEF] : [])).slice(0, 10);

  it("reads symbol, name and decimals", async () => {
    const c = chain({ [sel("decimals()")]: word(6n), [sel("symbol()")]: str("USDC"), [sel("name()")]: str("USD Coin"), [sel("balanceOf(address)")]: word(0n) });
    expect(await readToken(c, USDC.toLowerCase())).toEqual({ address: USDC, symbol: "USDC", name: "USD Coin", decimals: 6 });
  });

  it("takes an old token's bytes32 symbol", async () => {
    const b32 = "0x" + hex(new TextEncoder().encode("MKR")).padEnd(64, "0");
    const c = chain({ [sel("decimals()")]: word(18n), [sel("symbol()")]: b32, [sel("balanceOf(address)")]: word(0n) });
    expect(await readToken(c, USDC)).toMatchObject({ symbol: "MKR", name: "MKR", decimals: 18 });
  });

  it("refuses what isn't one", async () => {
    await expect(readToken(chain({}, false), USDC)).rejects.toThrow(/No contract/);
    await expect(readToken(chain({ [sel("decimals()")]: word(6n) }), USDC)).rejects.toThrow(/Not a token/);
    await expect(readToken(chain({ [sel("symbol()")]: str("X") }), USDC)).rejects.toThrow();
  });
});
