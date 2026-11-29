import "./LoadMoreButton.css";

export function LoadMoreButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="load-more-btn" type="button" onClick={onClick}>
      Load more
    </button>
  );
}
