import { createHash } from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519";
import { decodeBase58, encodeBase58 } from "./base58";

const METADATA_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
const PDA_MARKER = Buffer.from("ProgramDerivedAddress");

function onCurve(bytes: Uint8Array): boolean {
  try {
    ed25519.ExtendedPoint.fromHex(bytes);
    return true;
  } catch {
    return false;
  }
}

function findProgramAddress(seeds: Uint8Array[], program: Uint8Array): string | null {
  if (program.length !== 32) return null;
  for (let bump = 255; bump >= 0; bump -= 1) {
    const hash = createHash("sha256");
    for (const seed of seeds) hash.update(seed);
    hash.update(Buffer.from([bump]));
    hash.update(program);
    hash.update(PDA_MARKER);
    const out = new Uint8Array(hash.digest());
    if (!onCurve(out)) return encodeBase58(out);
  }
  return null;
}

export function metadataPda(mint: string): string | null {
  try {
    const program = decodeBase58(METADATA_PROGRAM);
    const mintBytes = decodeBase58(mint);
    if (!program || program.length !== 32 || !mintBytes || mintBytes.length !== 32) return null;
    return findProgramAddress([Buffer.from("metadata"), program, mintBytes], program);
  } catch {
    return null;
  }
}
