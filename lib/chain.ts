import { encodeBase58, isMintAddress } from "./base58";
import { cleanText, formatPercent, shortAddr } from "./text";
import type { AuthorityFlag, ChainView, ExtensionFinding, Status } from "./types";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const CLEARED_AUTHORITY = "11111111111111111111111111111111";

export type MetaplexMetadata = {
  updateAuthority: string;
  mint: string;
  name: string;
  symbol: string;
  uri: string;
  isMutable: boolean;
};

function readU32(buf: Uint8Array, offset: number): number | null {
  if (offset + 4 > buf.length) return null;
  return (
    buf[offset] |
    (buf[offset + 1] << 8) |
    (buf[offset + 2] << 16) |
    (buf[offset + 3] << 24)
  ) >>> 0;
}

function readString(buf: Uint8Array, offset: number): { value: string; offset: number } | null {
  const len = readU32(buf, offset);
  if (len === null || len > 512 || offset + 4 + len > buf.length) return null;
  const raw = Buffer.from(buf.subarray(offset + 4, offset + 4 + len)).toString("utf8");
  return { value: raw.replace(/\0/g, "").trim(), offset: offset + 4 + len };
}

export function decodeMetaplexMetadata(data: Uint8Array): MetaplexMetadata | null {
  if (data.length < 70 || data[0] !== 4) return null;
  const updateAuthority = encodeBase58(data.subarray(1, 33));
  const mint = encodeBase58(data.subarray(33, 65));
  const name = readString(data, 65);
  if (!name) return null;
  const symbol = readString(data, name.offset);
  if (!symbol) return null;
  const uri = readString(data, symbol.offset);
  if (!uri || uri.offset + 2 > data.length) return null;
  let offset = uri.offset + 2;
  if (offset >= data.length) return null;
  const creatorsOption = data[offset];
  offset += 1;
  if (creatorsOption === 1) {
    const count = readU32(data, offset);
    if (count === null || count > 5) return null;
    offset += 4 + count * 34;
  } else if (creatorsOption !== 0) {
    return null;
  }
  if (offset + 1 >= data.length) return null;
  return {
    updateAuthority,
    mint,
    name: name.value,
    symbol: symbol.value,
    uri: uri.value,
    isMutable: data[offset + 1] !== 0,
  };
}

export function isClearedAuthority(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length === 0 || trimmed === CLEARED_AUTHORITY;
}

export function setPubkey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!isMintAddress(trimmed) || trimmed === CLEARED_AUTHORITY) return null;
  return trimmed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function extensionMap(extensions: unknown): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(extensions)) return map;
  for (const item of extensions) {
    const rec = asRecord(item);
    if (!rec || typeof rec.extension !== "string") continue;
    map.set(rec.extension, asRecord(rec.state) ?? {});
  }
  return map;
}

export function riskyExtensions(extensions: unknown): ExtensionFinding[] {
  const map = extensionMap(extensions);
  const findings: ExtensionFinding[] = [];

  const delegate = setPubkey(map.get("permanentDelegate")?.delegate);
  if (delegate) {
    findings.push({
      level: "fail",
      text: `A permanent delegate (${shortAddr(delegate)}) can move or burn holder tokens.`,
      fix: "Revoke the permanent delegate.",
    });
  }

  const hook = map.get("transferHook");
  if (hook) {
    const program = setPubkey(hook.programId);
    const authority = setPubkey(hook.authority);
    if (program) {
      findings.push({
        level: "fail",
        text: `A transfer hook program is set (${shortAddr(program)}).`,
        fix: "Remove the transfer hook, or document why every transfer must call it.",
      });
    } else if (authority) {
      findings.push({
        level: "warn",
        text: "A transfer hook authority is set and can add a hook program later.",
        fix: "Revoke the transfer hook authority if transfers should stay unrestricted.",
      });
    }
  }

  const fee = map.get("transferFeeConfig");
  if (fee) {
    const newer = asRecord(fee.newerTransferFee);
    const older = asRecord(fee.olderTransferFee);
    const bps =
      (typeof newer?.transferFeeBasisPoints === "number" ? newer.transferFeeBasisPoints : null) ??
      (typeof older?.transferFeeBasisPoints === "number" ? older.transferFeeBasisPoints : null) ??
      0;
    const authority = setPubkey(fee.transferFeeConfigAuthority);
    if (bps > 0 || authority) {
      const pct = formatPercent(bps / 100);
      findings.push({
        level: bps >= 1000 ? "fail" : "warn",
        text: authority
          ? `Transfer fee is ${pct}, and an authority can change it.`
          : `Transfer fee is ${pct}.`,
        fix: "Set the transfer fee to zero and revoke the fee authority if listings should not take a fee.",
      });
    }
  }

  const initial = map.get("defaultAccountState");
  if (initial) {
    const accountState = String(initial.accountState ?? initial.state ?? "").toLowerCase();
    if (accountState === "frozen") {
      findings.push({
        level: "fail",
        text: "New token accounts start frozen.",
        fix: "Set the default account state to initialized.",
      });
    }
  }

  if (map.has("nonTransferable")) {
    findings.push({
      level: "fail",
      text: "Tokens are non-transferable.",
      fix: "Remove the non-transferable extension if holders must be able to move tokens.",
    });
  }

  const pause = map.get("pausableConfig") ?? map.get("pausable");
  if (pause) {
    if (pause.paused === true) {
      findings.push({
        level: "fail",
        text: "Transfers are paused.",
        fix: "Unpause the mint and revoke pause authority if trading should stay open.",
      });
    } else {
      findings.push({
        level: "fail",
        text: "The mint is pausable, so transfers can be stopped.",
        fix: "Revoke pause authority if a listing should not be pausable.",
      });
    }
  }

  return findings;
}

export function assessMetadata(input: {
  metaplex: MetaplexMetadata | null;
  metaplexPresent: boolean;
  extensions: unknown;
}): { status: Status; reason: string; fix: string | null; name: string | null; symbol: string | null } {
  const map = extensionMap(input.extensions);
  const notes: string[] = [];
  let mutable = false;
  let sawSignal = false;
  let name = input.metaplex?.name ? cleanText(input.metaplex.name, 80) : null;
  let symbol = input.metaplex?.symbol ? cleanText(input.metaplex.symbol, 20) : null;

  if (input.metaplex) {
    sawSignal = true;
    const who = shortAddr(input.metaplex.updateAuthority);
    if (input.metaplex.isMutable) {
      mutable = true;
      notes.push(`Metaplex metadata is mutable. Update authority is ${who}.`);
    } else {
      notes.push(`Metaplex metadata is immutable. Update authority is ${who}.`);
    }
  } else if (input.metaplexPresent) {
    sawSignal = true;
    mutable = true;
    notes.push("A Metaplex metadata account was found but could not be decoded.");
  }

  const tokenMeta = map.get("tokenMetadata");
  if (tokenMeta) {
    sawSignal = true;
    name = name ?? cleanText(tokenMeta.name, 80);
    symbol = symbol ?? cleanText(tokenMeta.symbol, 20);
    const authority = setPubkey(tokenMeta.updateAuthority);
    if (authority) {
      mutable = true;
      notes.push(`Token-2022 metadata update authority is ${shortAddr(authority)}.`);
    } else {
      notes.push("Token-2022 metadata update authority is cleared.");
    }
  }

  const pointer = map.get("metadataPointer");
  if (pointer) {
    sawSignal = true;
    const authority = setPubkey(pointer.authority);
    if (authority) {
      mutable = true;
      notes.push("Metadata pointer authority is still set, so the pointer can be moved.");
    } else {
      notes.push("Metadata pointer authority is cleared.");
    }
  }

  if (!sawSignal) {
    return {
      status: "warn",
      reason: "No Metaplex metadata account and no Token-2022 metadata were found.",
      fix: "Revoke update authority / set immutable.",
      name,
      symbol,
    };
  }

  if (mutable) {
    return {
      status: "warn",
      reason: notes.join(" "),
      fix: "Revoke update authority / set immutable.",
      name,
      symbol,
    };
  }

  return { status: "pass", reason: notes.join(" "), fix: null, name, symbol };
}

function rpcAuthority(info: Record<string, unknown> | null, key: string): { flag: AuthorityFlag; address: string | null } {
  if (!info || !(key in info)) return { flag: "missing", address: null };
  const value = info[key];
  if (isClearedAuthority(value)) return { flag: "revoked", address: null };
  const address = setPubkey(value);
  if (address) return { flag: "active", address };
  return { flag: "missing", address: null };
}

export function buildChainView(input: {
  accountFound: boolean;
  owner: string | null;
  parsedType: string | null;
  parsedInfo: Record<string, unknown> | null;
  metaplex: Uint8Array | null;
}): ChainView {
  const emptyAuthorities = {
    mintAuthority: "missing" as const,
    freezeAuthority: "missing" as const,
    mintAuthorityAddress: null,
    freezeAuthorityAddress: null,
    extensions: [] as ExtensionFinding[],
    name: null,
    symbol: null,
    program: null,
  };

  if (!input.accountFound) {
    return {
      state: "not_found",
      ...emptyAuthorities,
      metadataStatus: "unavailable",
      metadataReason: "No account exists at this address, so metadata could not be read.",
      metadataFix: "Paste the token mint address. A pool or wallet address will not work.",
    };
  }

  const program =
    input.owner === TOKEN_2022_PROGRAM ? "token2022" : input.owner === TOKEN_PROGRAM ? "spl" : null;
  if (program === null || input.parsedType !== "mint" || !input.parsedInfo) {
    return {
      state: "not_mint",
      ...emptyAuthorities,
      metadataStatus: "unavailable",
      metadataReason: "This account is not a token mint, so metadata was not checked.",
      metadataFix: "Paste the mint address from Solscan, not a pool or a wallet.",
    };
  }

  const mintAuth = rpcAuthority(input.parsedInfo, "mintAuthority");
  const freezeAuth = rpcAuthority(input.parsedInfo, "freezeAuthority");
  const meta = assessMetadata({
    metaplex: input.metaplex ? decodeMetaplexMetadata(input.metaplex) : null,
    metaplexPresent: input.metaplex !== null && input.metaplex.length > 0,
    extensions: input.parsedInfo.extensions,
  });

  return {
    state: "ok",
    program,
    mintAuthority: mintAuth.flag,
    freezeAuthority: freezeAuth.flag,
    mintAuthorityAddress: mintAuth.address,
    freezeAuthorityAddress: freezeAuth.address,
    metadataStatus: meta.status,
    metadataReason: meta.reason,
    metadataFix: meta.fix,
    extensions: program === "token2022" ? riskyExtensions(input.parsedInfo.extensions) : [],
    name: meta.name,
    symbol: meta.symbol,
  };
}
