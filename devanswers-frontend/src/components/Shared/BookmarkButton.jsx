import { Button } from 'react-bootstrap';
import { FaBookmark, FaRegBookmark } from 'react-icons/fa';
import { useDispatch, useSelector } from 'react-redux';
import {
  toggleBookmark,
  selectIsBookmarked,
  selectIsBookmarkPending,
} from '../../reducers/bookmarkSlice';
import './BookmarkButton.css';

/**
 * Save/unsave control shown on QuestionCard and QuestionContent.
 * Handles the auth guard internally, like VoteButtons.
 */
const BookmarkButton = ({ questionId, className = '' }) => {
  const dispatch = useDispatch();
  const { userInfo } = useSelector((state) => state.user);
  const isSaved = useSelector((state) => selectIsBookmarked(state, questionId));
  const isPending = useSelector((state) => selectIsBookmarkPending(state, questionId));

  const handleClick = async (e) => {
    // Never let the click reach a surrounding card link.
    e.preventDefault();
    e.stopPropagation();

    if (!userInfo) {
      alert('You must be logged in to save a question.');
      return;
    }

    const result = await dispatch(toggleBookmark({ questionId, save: !isSaved }));
    // A toggle skipped by the thunk's `condition` (already pending) is not a failure.
    if (toggleBookmark.rejected.match(result) && !result.meta.condition) {
      alert("Couldn't update saved questions. Please try again.");
    }
  };

  const label = isSaved ? 'Unsave question' : 'Save question';

  return (
    <Button
      variant="link"
      className={`p-0 bookmark-btn ${isSaved ? 'bookmark-btn--saved' : ''} ${className}`.trim()}
      onClick={handleClick}
      disabled={isPending}
      aria-pressed={isSaved}
      aria-label={label}
      title={label}
    >
      {isSaved ? <FaBookmark /> : <FaRegBookmark />}
    </Button>
  );
};

export default BookmarkButton;
