// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IdentityRegistry
 * @notice On-chain registry for a decentralized face-identity system.
 *
 * Design principles (see project README):
 *  - The chain NEVER stores a raw face descriptor or image. It stores only:
 *      * the IPFS CID of an AES-GCM encrypted descriptor blob, and
 *      * a `commitment` hash of the plaintext descriptor used as an integrity
 *        check after the client decrypts the blob.
 *  - Usernames are stored as their keccak256 hash so no plaintext username is
 *    kept on-chain, and to give O(1) lookups.
 *  - Each identity is owned by the wallet address that registered it; only that
 *    owner may revoke it.
 *
 * Duplicate-FACE detection is intentionally NOT done here — see
 * frontend/src/services/dedupService.js for why (it would require either an
 * encrypted off-chain index or ZK "not-in-set" proofs).
 */
contract IdentityRegistry {
    struct Identity {
        address owner; // wallet that registered this identity
        string cid; // IPFS CID of the encrypted descriptor blob
        bytes32 commitment; // keccak256 of the plaintext descriptor (integrity)
        uint64 createdAt; // block timestamp at registration
        bool revoked; // soft-delete flag
        bool exists; // distinguishes "never registered" from default struct
    }

    // usernameHash => Identity
    mapping(bytes32 => Identity) private _identities;

    event IdentityRegistered(
        bytes32 indexed usernameHash,
        address indexed owner,
        string cid,
        bytes32 commitment,
        uint64 createdAt
    );

    event IdentityRevoked(bytes32 indexed usernameHash, address indexed owner);

    /**
     * @notice Register a new identity under `usernameHash`.
     * @param usernameHash keccak256 of the (normalized) username, computed client-side.
     * @param cid          IPFS CID of the encrypted descriptor blob.
     * @param commitment   keccak256 of the plaintext descriptor.
     *
     * Reverts if the username is already taken by a non-revoked identity.
     */
    function register(
        bytes32 usernameHash,
        string calldata cid,
        bytes32 commitment
    ) external {
        require(usernameHash != bytes32(0), "IdentityRegistry: empty username");
        require(bytes(cid).length > 0, "IdentityRegistry: empty cid");
        require(commitment != bytes32(0), "IdentityRegistry: empty commitment");

        Identity storage id = _identities[usernameHash];
        // A revoked identity frees the username for re-registration.
        require(!id.exists || id.revoked, "IdentityRegistry: username taken");

        id.owner = msg.sender;
        id.cid = cid;
        id.commitment = commitment;
        id.createdAt = uint64(block.timestamp);
        id.revoked = false;
        id.exists = true;

        emit IdentityRegistered(usernameHash, msg.sender, cid, commitment, id.createdAt);
    }

    /**
     * @notice Fetch a stored identity.
     * @dev Reverts if the identity does not exist or has been revoked.
     */
    function getIdentity(bytes32 usernameHash)
        external
        view
        returns (
            address owner,
            string memory cid,
            bytes32 commitment,
            uint64 createdAt
        )
    {
        Identity storage id = _identities[usernameHash];
        require(id.exists && !id.revoked, "IdentityRegistry: not found");
        return (id.owner, id.cid, id.commitment, id.createdAt);
    }

    /**
     * @notice True if `usernameHash` maps to an active (non-revoked) identity.
     * @dev Used by the register flow to reject duplicate usernames.
     */
    function exists(bytes32 usernameHash) external view returns (bool) {
        Identity storage id = _identities[usernameHash];
        return id.exists && !id.revoked;
    }

    /**
     * @notice Revoke an identity. Only the original owner may call this.
     * @dev Frees the username for future re-registration.
     */
    function revoke(bytes32 usernameHash) external {
        Identity storage id = _identities[usernameHash];
        require(id.exists && !id.revoked, "IdentityRegistry: not found");
        require(id.owner == msg.sender, "IdentityRegistry: not owner");

        id.revoked = true;
        emit IdentityRevoked(usernameHash, msg.sender);
    }
}
