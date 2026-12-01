import { useState } from 'react';
import { Card, Row, Col, Badge } from 'react-bootstrap';
import { useDispatch, useSelector } from 'react-redux';
import { FaUser, FaClock } from 'react-icons/fa';
import { voteQuestion } from '../../reducers/questionSlice';
import { formatDate } from '../../utils/timeFormat';
import VoteButtons from '../Shared/VoteButtons';
import BookmarkButton from '../Shared/BookmarkButton';
import EditButton from '../Shared/EditButton';
import EditedIndicator from '../Shared/EditedIndicator';
import QuestionEditForm from './QuestionEditForm';
import './QuestionContent.css';

const QuestionContent = ({ question }) => {

  const dispatch = useDispatch();
  const { userInfo } = useSelector((state) => state.user);
  const [isEditing, setIsEditing] = useState(false);

  // Only the author sees the pencil; the API enforces the same rule.
  const isAuthor = !!userInfo?.userId && userInfo.userId === question.author?._id;

  if (isEditing) {
    return (
      <Card className="mb-4 qcontent-body-card">
        <Card.Body className="p-3 p-sm-4">
          <h2 className="h5 mb-3 qcontent-edit-heading">Edit your question</h2>
          <QuestionEditForm
            question={question}
            onCancel={() => setIsEditing(false)}
            onSaved={() => setIsEditing(false)}
          />
        </Card.Body>
      </Card>
    );
  }

  return (
    <>
      {/* Question Header */}
      <Card className="mb-4 qcontent-header-card">
        <Card.Body className="p-3 p-sm-4">
          <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
            <Card.Title as="h2" className="mb-0 qcontent-title">
              {question.title}
            </Card.Title>
            {/* Header actions: bookmark, then the author's edit pencil */}
            <div className="d-flex align-items-center gap-3 qcontent-actions">
              <BookmarkButton questionId={question._id} className="qcontent-bookmark-btn" />
              {isAuthor && (
                <EditButton
                  label="Edit question"
                  onClick={() => setIsEditing(true)}
                  className="qcontent-edit-btn"
                />
              )}
            </div>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-3 gap-sm-4 qcontent-meta">
            <span className="d-flex align-items-center gap-2">
              <FaClock />
              Asked {formatDate(question.createdAt)}
            </span>
            <EditedIndicator editedAt={question.editedAt} />
          </div>
        </Card.Body>
      </Card>

      {/* Question Content */}
      <Card className="mb-4 qcontent-body-card">
        <Card.Body className="p-3 p-sm-4">
          <Row>
            {/* Voting Controls */}
            <Col xs="auto" className="d-flex flex-column align-items-center pe-3 pe-sm-4">
              <VoteButtons
                voteCount={question.voteCount}
                authorId={question.author?._id}
                onVote={(voteType) => dispatch(voteQuestion({ question, voteType }))}
                variant="outline-secondary"
                upClassName="mb-2 qcontent-vote-btn"
                downClassName="mt-2 qcontent-vote-btn"
                countClassName="qcontent-vote-count"
                upIconClassName="qcontent-icon-up"
                downIconClassName="qcontent-icon-down"
                itemType="question"
              />
            </Col>
            
            {/* Main Content */}
            <Col>
              <div className="mb-4 qcontent-description">
                {question.description}
              </div>
              
              <div className="mb-4">
                {question.tags?.map((tag) => (
                  <Badge 
                    key={tag._id} 
                    className="me-2 mb-2 qcontent-tag-badge"
                  >
                    {tag.name}
                  </Badge>
                ))}
              </div>
              
              <div 
                className="d-flex align-items-center gap-2 qcontent-author-row" 
              >
                <FaUser className="qcontent-icon-sm" />
                <span>Posted by </span>
                <strong className="qcontent-author-name">{question.author?.name}</strong>
              </div>
            </Col>
          </Row>
        </Card.Body>
      </Card>
    </>
  );
};

export default QuestionContent;
