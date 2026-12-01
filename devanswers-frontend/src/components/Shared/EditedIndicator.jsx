import { formatDate } from '../../utils/timeFormat';
import './EditedIndicator.css';

/**
 * "Edited {date}" label for posts whose content the author has changed.
 * Driven by `editedAt` (set only by edits), never by `updatedAt`, which votes
 * and view counts also change.
 */
const EditedIndicator = ({ editedAt, className = '' }) => {
  if (!editedAt) {
    return null;
  }

  return (
    <span
      className={`edited-indicator ${className}`.trim()}
      title={new Date(editedAt).toLocaleString()}
    >
      {`Edited ${formatDate(editedAt)}`}
    </span>
  );
};

export default EditedIndicator;
