/**
 * StatusBanner
 * ------------
 * Small presentational component for loading/error/success messaging.
 *
 * Props:
 *   - status: { type: "info"|"ok"|"warn"|"err", message: string, loading?: bool }
 *             or null to render nothing.
 */
export default function StatusBanner({ status }) {
  if (!status || !status.message) return null;
  const type = status.type || "info";
  return (
    <div className={`banner banner--${type}`} role="status" aria-live="polite">
      {status.loading ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{status.message}</span>
    </div>
  );
}
