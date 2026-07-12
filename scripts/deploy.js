const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

/**
 * Deploys IdentityRegistry and writes the address + ABI to
 * frontend/src/contracts/deployment.json so the frontend can pick it up
 * without manual copy/paste.
 *
 * Usage:
 *   npx hardhat run scripts/deploy.js --network localhost
 *   npx hardhat run scripts/deploy.js --network amoy   (spends test funds!)
 */
async function main() {
  const network = hre.network.name;
  console.log(`Deploying IdentityRegistry to network: ${network}`);

  const [deployer] = await hre.ethers.getSigners();
  console.log(`Deployer: ${deployer.address}`);

  const Factory = await hre.ethers.getContractFactory("IdentityRegistry");
  const registry = await Factory.deploy();
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log(`IdentityRegistry deployed at: ${address}`);

  // Persist the deployment so the frontend can read address + ABI.
  const artifact = await hre.artifacts.readArtifact("IdentityRegistry");
  const outDir = path.join(__dirname, "..", "frontend", "src", "contracts");
  fs.mkdirSync(outDir, { recursive: true });

  const deployment = {
    address,
    network,
    chainId: Number((await hre.ethers.provider.getNetwork()).chainId),
    abi: artifact.abi,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(outDir, "deployment.json"),
    JSON.stringify(deployment, null, 2)
  );
  console.log(`Wrote deployment info to frontend/src/contracts/deployment.json`);
  console.log(
    `\nNext: set VITE_CONTRACT_ADDRESS=${address} in frontend/.env (or rely on deployment.json).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
