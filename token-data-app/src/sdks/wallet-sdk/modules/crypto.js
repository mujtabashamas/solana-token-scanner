const crypto = require("crypto");

function generateKey(passphrase) {
  return crypto.createHash("sha256").update(passphrase).digest();
}

async function encrypt(text, passphrase) {
  try {
    const iv = crypto.randomBytes(16);
    const key = generateKey(passphrase);
    const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);

    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");

    return {
      data: iv.toString("hex") + encrypted,
      status: true,
      message: "Encryption successful",
    };
  } catch (error) {
    console.error("Encryption Error:", error);
    return {
      data: null,
      status: false,
      message: error?.message || "Encryption failed",
    };
  }
}

async function decrypt(encrypted, passphrase) {
  try {
    const iv = Buffer.from(encrypted.slice(0, 32), "hex");
    const encryptedText = encrypted.slice(32);
    const key = generateKey(passphrase);

    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    let decrypted = decipher.update(encryptedText, "hex", "utf8");
    decrypted += decipher.final("utf8");

    return {
      data: decrypted,
      status: true,
      message: "Decryption successful",
    };
  } catch (error) {
    console.error("Decryption Error:", error);
    return {
      data: null,
      status: false,
      message: error?.message || "Decryption failed",
    };
  }
}

module.exports = {
  encrypt,
  decrypt,
};
