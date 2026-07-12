import { useEffect, useState } from "react";
import RegisterForm from "./components/RegisterForm.jsx";
import LoginForm from "./components/LoginForm.jsx";
import JournalApp from "./components/JournalApp.jsx";
import StatusBanner from "./components/StatusBanner.jsx";
import { connectWallet, hasWallet } from "./services/chainService.js";

/**
 * App
 * ---
 * Top-level shell: wallet connection + Register/Login tabs.
 * Wallet state lives here and is passed down to RegisterForm (which needs a
 * signer to send the register transaction).
 */
export default function App() {
  const [tab, setTab] = useState("register");
  const [account, setAccount] = useState(null);
  const [walletStatus, setWalletStatus] = useState(null);
  const [user, setUser] = useState(null);

  // React to account/chain changes from MetaMask.
  useEffect(() => {
    if (!hasWallet()) return;
    const onAccounts = (accounts) => setAccount(accounts?.[0] || null);
    const onChain = () => window.location.reload();
    window.ethereum.on?.("accountsChanged", onAccounts);
    window.ethereum.on?.("chainChanged", onChain);
    return () => {
      window.ethereum.removeListener?.("accountsChanged", onAccounts);
      window.ethereum.removeListener?.("chainChanged", onChain);
    };
  }, []);

  async function handleConnect() {
    setWalletStatus({ type: "info", message: "Connecting wallet…", loading: true });
    try {
      const addr = await connectWallet();
      setAccount(addr);
      setWalletStatus(null);
    } catch (e) {
      setWalletStatus({ type: "err", message: e.message || String(e) });
    }
  }

  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__title">
          Decentralized <span>Face Identity</span>
        </div>
        <div className="wallet">
          {!hasWallet() ? (
            <span className="muted">MetaMask not detected</span>
          ) : account ? (
            <span>Connected: {short(account)}</span>
          ) : (
            <button className="btn btn--ghost" style={{ width: "auto" }} onClick={handleConnect}>
              Connect wallet
            </button>
          )}
        </div>
      </header>

      <StatusBanner status={walletStatus} />

      {user ? (
        <JournalApp username={user} onLogout={() => setUser(null)} />
      ) : (
        <>
          <div className="tabs">
            <button
              className={tab === "register" ? "active" : ""}
              onClick={() => setTab("register")}
            >
              Register
            </button>
            <button
              className={tab === "login" ? "active" : ""}
              onClick={() => setTab("login")}
            >
              Login
            </button>
          </div>

          {tab === "register" ? (
            <RegisterForm account={account} />
          ) : (
            <LoginForm onLoginSuccess={(username) => setUser(username)} />
          )}
        </>
      )}

      <p className="muted" style={{ marginTop: 20, textAlign: "center" }}>
        Your face descriptor is encrypted in your browser with a key derived from
        your password. Only the encrypted blob reaches IPFS; only its CID and a
        commitment hash go on-chain. Raw descriptors and images are never stored.
      </p>
    </div>
  );
}
