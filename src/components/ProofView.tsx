/** Full-screen preview for a saved proof image — tap anywhere to
    close, optional Remove deletes it from the record. */
export default function ProofView({
  src,
  onClose,
  onRemove,
}: {
  src: string;
  onClose: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className="proof-view" onClick={onClose}>
      <img src={src} alt="Proof" />
      <div className="proof-actions" onClick={(e) => e.stopPropagation()}>
        {onRemove && (
          <button className="btn mini danger" onClick={onRemove}>
            Remove proof
          </button>
        )}
        <button className="btn mini" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
