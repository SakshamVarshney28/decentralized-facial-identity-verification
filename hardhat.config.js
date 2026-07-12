require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

/**
 * Hardhat configuration.
 *
 * Local development uses the built-in Hardhat network / `hardhat node`.
 * Polygon Amoy testnet config is included but commented values must be
 * supplied via the root `.env` file (copy from `.env.example`).
 *
 * Deploying to Amoy spends (test) funds and touches a public network —
 * only do that intentionally.
 */

const AMOY_RPC_URL = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology";
const DEPLOYER_PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY || "";

/** @type {import('hardhat/config').HardhatUserConfig} */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    // Default in-process network used by `hardhat test`.
    hardhat: {
      chainId: 31337,
    },
    // Persistent local node started with `npx hardhat node`.
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    // Polygon Amoy testnet. Requires AMOY_RPC_URL + DEPLOYER_PRIVATE_KEY in .env.
    amoy: {
      url: AMOY_RPC_URL,
      chainId: 80002,
      accounts: DEPLOYER_PRIVATE_KEY ? [DEPLOYER_PRIVATE_KEY] : [],
    },
  },
  // For contract verification on the Amoy explorer (optional).
  etherscan: {
    apiKey: {
      polygonAmoy: process.env.POLYGONSCAN_API_KEY || "",
    },
  },
};
