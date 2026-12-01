import { useState } from 'react';
import { Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useDispatch } from 'react-redux';
import { editAnswer } from '../../reducers/questionSlice';

const AnswerEditForm = ({ answer, onCancel, onSaved }) => {
  const dispatch = useDispatch();

  const [answerText, setAnswerText] = useState(answer.answerText ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const validationError = answerText.trim() ? '' : 'Answer text is required';
  const isUnchanged = answerText === (answer.answerText ?? '');
  const canSave = !validationError && !isUnchanged && !saving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError('');
    try {
      await dispatch(editAnswer({ answerId: answer._id, answerText })).unwrap();
      onSaved();
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Failed to update answer. Please try again.');
      setSaving(false);
    }
  };

  return (
    <Form onSubmit={handleSubmit} noValidate className="mb-2">
      {error && <Alert variant="danger">{error}</Alert>}

      <Form.Group className="mb-2" controlId={`edit-answer-${answer._id}`}>
        <Form.Label visuallyHidden>Answer text</Form.Label>
        <Form.Control
          as="textarea"
          rows={5}
          value={answerText}
          onChange={(e) => setAnswerText(e.target.value)}
          isInvalid={!!validationError}
        />
        {validationError && (
          <Form.Control.Feedback type="invalid">{validationError}</Form.Control.Feedback>
        )}
      </Form.Group>

      <div className="d-flex gap-2 justify-content-end">
        <Button size="sm" variant="outline-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="primary" disabled={!canSave}>
          {saving ? (
            <>
              <Spinner animation="border" size="sm" className="me-2" />
              Saving...
            </>
          ) : (
            'Save changes'
          )}
        </Button>
      </div>
    </Form>
  );
};

export default AnswerEditForm;
