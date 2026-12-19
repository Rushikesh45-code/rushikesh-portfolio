import argon2 from "argon2";

// OWASP minimum Argon2id recommendations.
export const ARGON2_MEMORY_COST_KIB = 19456;
export const ARGON2_TIME_COST = 2;
export const ARGON2_PARALLELISM = 1;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: ARGON2_MEMORY_COST_KIB,
    timeCost: ARGON2_TIME_COST,
    parallelism: ARGON2_PARALLELISM,
  });
}

export async function verifyPassword(
  phcHash: string,
  candidate: string,
): Promise<boolean> {
  try {
    return await argon2.verify(phcHash, candidate);
  } catch {
    return false;
  }
}
