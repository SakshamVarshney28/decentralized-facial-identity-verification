const { expect } = require("chai");
const { ethers } = require("hardhat");

/**
 * Basic behavioural tests for IdentityRegistry:
 *  - register success + event
 *  - duplicate username rejection
 *  - getIdentity returns stored data
 *  - exists() reflects state
 *  - revoke (owner-only) and re-registration after revoke
 */
describe("IdentityRegistry", function () {
  let registry;
  let owner, other;

  // Helper mirroring the client: keccak256 of the normalized username.
  const usernameHash = (name) =>
    ethers.keccak256(ethers.toUtf8Bytes(name.trim().toLowerCase()));

  const CID = "bafybeigdyrexampleexampleexampleexampleexampleexampleex";
  const COMMITMENT = ethers.keccak256(ethers.toUtf8Bytes("descriptor-bytes"));

  beforeEach(async function () {
    [owner, other] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("IdentityRegistry");
    registry = await Factory.deploy();
    await registry.waitForDeployment();
  });

  it("registers a new identity and emits an event", async function () {
    const uh = usernameHash("alice");

    await expect(registry.register(uh, CID, COMMITMENT))
      .to.emit(registry, "IdentityRegistered")
      .withArgs(uh, owner.address, CID, COMMITMENT, anyUint());

    expect(await registry.exists(uh)).to.equal(true);
  });

  it("rejects a duplicate username", async function () {
    const uh = usernameHash("bob");
    await registry.register(uh, CID, COMMITMENT);

    await expect(
      registry.connect(other).register(uh, CID, COMMITMENT)
    ).to.be.revertedWith("IdentityRegistry: username taken");
  });

  it("returns stored data from getIdentity", async function () {
    const uh = usernameHash("carol");
    await registry.register(uh, CID, COMMITMENT);

    const [ownerAddr, cid, commitment, createdAt] =
      await registry.getIdentity(uh);

    expect(ownerAddr).to.equal(owner.address);
    expect(cid).to.equal(CID);
    expect(commitment).to.equal(COMMITMENT);
    expect(createdAt).to.be.greaterThan(0n);
  });

  it("reverts getIdentity for unknown username", async function () {
    await expect(
      registry.getIdentity(usernameHash("nobody"))
    ).to.be.revertedWith("IdentityRegistry: not found");
  });

  it("only the owner can revoke, and revoke frees the username", async function () {
    const uh = usernameHash("dave");
    await registry.register(uh, CID, COMMITMENT);

    // non-owner cannot revoke
    await expect(
      registry.connect(other).revoke(uh)
    ).to.be.revertedWith("IdentityRegistry: not owner");

    // owner revokes
    await expect(registry.revoke(uh))
      .to.emit(registry, "IdentityRevoked")
      .withArgs(uh, owner.address);

    expect(await registry.exists(uh)).to.equal(false);
    await expect(registry.getIdentity(uh)).to.be.revertedWith(
      "IdentityRegistry: not found"
    );

    // username is free again — a different account can claim it
    await expect(registry.connect(other).register(uh, CID, COMMITMENT)).to.not
      .be.reverted;
    const [ownerAddr] = await registry.getIdentity(uh);
    expect(ownerAddr).to.equal(other.address);
  });

  it("validates inputs", async function () {
    const uh = usernameHash("eve");
    await expect(
      registry.register(ethers.ZeroHash, CID, COMMITMENT)
    ).to.be.revertedWith("IdentityRegistry: empty username");
    await expect(registry.register(uh, "", COMMITMENT)).to.be.revertedWith(
      "IdentityRegistry: empty cid"
    );
    await expect(
      registry.register(uh, CID, ethers.ZeroHash)
    ).to.be.revertedWith("IdentityRegistry: empty commitment");
  });
});

// Matcher helper: chai-matchers exposes anyValue; for timestamps we accept any uint.
function anyUint() {
  const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
  return anyValue;
}
