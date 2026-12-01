import { useState } from 'react';
import { Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useDispatch } from 'react-redux';
import { editQuestion } from '../../reducers/questionSlice';

// Same rules as the API: trimmed, empty entries dropped, duplicates removed.
const parseTagNames = (tags) => [
  ...new Set(tags.split(',').map((tag) => tag.trim()).filter(Boolean)),
];

const tagNamesOf = (question) => (question.tags ?? []).map((tag) => tag.name ?? tag);

const QuestionEditForm = ({ question, onCancel, onSaved }) => {
  const dispatch = useDispatch();
  const originalTagNames = tagNamesOf(question);

  const [title, setTitle] = useState(question.title ?? '');
  const [description, setDescription] = useState(question.description ?? '');
  const [tags, setTags] = useState(originalTagNames.join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const tagNames = parseTagNames(tags);
  const errors = {
    title: title.trim() ? '' : 'Title is required',
    description: description.trim() ? '' : 'Description is required',
    tags: tagNames.length > 0 ? '' : 'At least one tag is required',
  };
  const isValid = !errors.title && !errors.description && !errors.tags;
  const isUnchanged =
    title.trim() === (question.title ?? '').trim() &&
    description === (question.description ?? '') &&
    tagNames.join(',') === originalTagNames.join(',');
  const canSave = isValid && !isUnchanged && !saving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError('');
    try {
      await dispatch(editQuestion({ id: question._id, title, description, tags })).unwrap();
      onSaved();
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Failed to update question. Please try again.');
      setSaving(false);
    }
  };

  const idPrefix = `edit-question-${question._id}`;

  return (
    <Form onSubmit={handleSubmit} noValidate>
      {error && <Alert variant="danger">{error}</Alert>}

      <Form.Group className="mb-3" controlId={`${idPrefix}-title`}>
        <Form.Label>Title</Form.Label>
        <Form.Control
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          isInvalid={!!errors.title}
        />
        {errors.title && (
          <Form.Control.Feedback type="invalid">{errors.title}</Form.Control.Feedback>
        )}
      </Form.Group>

      <Form.Group className="mb-3" controlId={`${idPrefix}-description`}>
        <Form.Label>Description</Form.Label>
        <Form.Control
          as="textarea"
          rows={6}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          isInvalid={!!errors.description}
        />
        {errors.description && (
          <Form.Control.Feedback type="invalid">{errors.description}</Form.Control.Feedback>
        )}
      </Form.Group>

      <Form.Group className="mb-3" controlId={`${idPrefix}-tags`}>
        <Form.Label>Tags</Form.Label>
        <Form.Control
          type="text"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          isInvalid={!!errors.tags}
        />
        {errors.tags ? (
          <Form.Control.Feedback type="invalid">{errors.tags}</Form.Control.Feedback>
        ) : (
          <Form.Text muted>Separate tags with commas.</Form.Text>
        )}
      </Form.Group>

      <div className="d-flex gap-2 justify-content-end">
        <Button variant="outline-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!canSave}>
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

export default QuestionEditForm;
