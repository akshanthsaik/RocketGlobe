import type { ReactNode } from "react";
import { usePaginatedList } from "../../hooks/usePaginatedList";
import { LoadMoreButton } from "../../ui/LoadMoreButton";
import { SearchField } from "../../ui/SearchField";
import "./ListView.css";

const PAGE_SIZE = 150;

interface ListViewProps<T> {
  search: { input: string; onChange: (value: string) => void };
  placeholder: string;
  /** Sits between the search box and the result count. */
  controls?: ReactNode;
  items: T[];
  /** Plural noun for the "12 of 40 pads" line. */
  noun: string;
  renderItem: (item: T) => ReactNode;
  /** A sticky head over the rows, shown only while there are rows. */
  head?: ReactNode;
  /** Shown in place of the rows when there are none. */
  empty: ReactNode;
}

/** Every sidebar list: search and controls fixed over a paged scroller. */
export function ListView<T>({
  search,
  placeholder,
  controls,
  items,
  noun,
  renderItem,
  head,
  empty,
}: ListViewProps<T>) {
  const { visibleItems, canLoadMore, loadMore, onScroll } = usePaginatedList(
    items,
    PAGE_SIZE,
  );

  return (
    <div className="list-view">
      <div className="list-view-header">
        <SearchField
          value={search.input}
          onChange={search.onChange}
          placeholder={placeholder}
        />
        {controls}
        <div className="result-count">
          {visibleItems.length} of {items.length} {noun}
        </div>
      </div>

      <div className="list-view-scroll" onScroll={onScroll}>
        {items.length > 0 ? head : empty}
        {visibleItems.map(renderItem)}
        {canLoadMore && <LoadMoreButton onClick={loadMore} />}
      </div>
    </div>
  );
}
