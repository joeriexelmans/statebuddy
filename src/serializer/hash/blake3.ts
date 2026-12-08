import { blake3 } from "@noble/hashes/blake3.js";
import { HashFn } from "../writer";

export const blake3hash: HashFn = {
  fn: blake3,
  len: 32,
}