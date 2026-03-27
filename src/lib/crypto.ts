
/**
 * End-to-End Encryption Utilities using Web Crypto API
 */

// Helper to convert ArrayBuffer to Base64
const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
};

// Helper to convert Base64 to ArrayBuffer
const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

/**
 * Generates an RSA-OAEP key pair for asymmetric encryption
 */
export const generateKeyPair = async (): Promise<{ publicKey: string; privateKey: CryptoKey }> => {
  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"]
  );

  const exportedPublic = await window.crypto.subtle.exportKey("spki", keyPair.publicKey);
  const publicKeyBase64 = arrayBufferToBase64(exportedPublic);

  return {
    publicKey: publicKeyBase64,
    privateKey: keyPair.privateKey,
  };
};

/**
 * Imports a public key from Base64
 */
export const importPublicKey = async (publicKeyBase64: string): Promise<CryptoKey> => {
  const buffer = base64ToArrayBuffer(publicKeyBase64);
  return await window.crypto.subtle.importKey(
    "spki",
    buffer,
    {
      name: "RSA-OAEP",
      hash: "SHA-256",
    },
    true,
    ["encrypt"]
  );
};

/**
 * Encrypts a symmetric key using a public key
 */
export const wrapKey = async (symmetricKey: CryptoKey, publicKey: CryptoKey): Promise<string> => {
  const exportedSymmetric = await window.crypto.subtle.exportKey("raw", symmetricKey);
  const encryptedSymmetric = await window.crypto.subtle.encrypt(
    { name: "RSA-OAEP" },
    publicKey,
    exportedSymmetric
  );
  return arrayBufferToBase64(encryptedSymmetric);
};

/**
 * Decrypts a symmetric key using a private key
 */
export const unwrapKey = async (wrappedKeyBase64: string, privateKey: CryptoKey): Promise<CryptoKey> => {
  const buffer = base64ToArrayBuffer(wrappedKeyBase64);
  const decryptedSymmetric = await window.crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    buffer
  );
  return await window.crypto.subtle.importKey(
    "raw",
    decryptedSymmetric,
    { name: "AES-GCM" },
    true,
    ["encrypt", "decrypt"]
  );
};

/**
 * Generates a random symmetric key (AES-GCM)
 */
export const generateSymmetricKey = async (): Promise<CryptoKey> => {
  return await window.crypto.subtle.generateKey(
    {
      name: "AES-GCM",
      length: 256,
    },
    true,
    ["encrypt", "decrypt"]
  );
};

/**
 * Encrypts data using a symmetric key
 */
export const encryptData = async (data: string, key: CryptoKey): Promise<{ ciphertext: string; iv: string }> => {
  const encoder = new TextEncoder();
  const encodedData = encoder.encode(data);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  
  const ciphertext = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv,
    },
    key,
    encodedData
  );

  return {
    ciphertext: arrayBufferToBase64(ciphertext),
    iv: arrayBufferToBase64(iv),
  };
};

/**
 * Decrypts data using a symmetric key
 */
export const decryptData = async (ciphertextBase64: string, ivBase64: string, key: CryptoKey): Promise<string> => {
  const ciphertext = base64ToArrayBuffer(ciphertextBase64);
  const iv = base64ToArrayBuffer(ivBase64);
  
  const decrypted = await window.crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(iv),
    },
    key,
    ciphertext
  );

  const decoder = new TextDecoder();
  return decoder.decode(decrypted);
};

/**
 * Exports an RSA private key to Base64 (pkcs8)
 */
export const exportPrivateKey = async (key: CryptoKey): Promise<string> => {
  const exported = await window.crypto.subtle.exportKey("pkcs8", key);
  return arrayBufferToBase64(exported);
};

/**
 * Imports an RSA private key from Base64 (pkcs8)
 */
export const importPrivateKey = async (keyBase64: string): Promise<CryptoKey> => {
  const buffer = base64ToArrayBuffer(keyBase64);
  return await window.crypto.subtle.importKey(
    "pkcs8",
    buffer,
    {
      name: "RSA-OAEP",
      hash: "SHA-256",
    },
    true,
    ["decrypt"]
  );
};

/**
 * Exports a symmetric key to Base64 (for local storage or similar)
 */
export const exportSymmetricKey = async (key: CryptoKey): Promise<string> => {
  const exported = await window.crypto.subtle.exportKey("raw", key);
  return arrayBufferToBase64(exported);
};

/**
 * Imports a symmetric key from Base64
 */
export const importSymmetricKey = async (keyBase64: string): Promise<CryptoKey> => {
  const buffer = base64ToArrayBuffer(keyBase64);
  return await window.crypto.subtle.importKey(
    "raw",
    buffer,
    { name: "AES-GCM" },
    true,
    ["encrypt", "decrypt"]
  );
};
