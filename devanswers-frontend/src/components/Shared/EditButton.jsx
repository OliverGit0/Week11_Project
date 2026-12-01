import { Button } from 'react-bootstrap';
import { FaPencilAlt } from 'react-icons/fa';
import './EditButton.css';

/**
 * Small pencil affordance for authors on the question page.
 * Callers decide visibility (author only); this only renders and reports clicks.
 */
const EditButton = ({ label, onClick, className = '' }) => (
  <Button
    variant="link"
    className={`p-0 edit-btn ${className}`.trim()}
    onClick={onClick}
    aria-label={label}
    title={label}
  >
    <FaPencilAlt />
  </Button>
);

export default EditButton;
