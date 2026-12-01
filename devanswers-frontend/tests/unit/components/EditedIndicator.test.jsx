import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import EditedIndicator from '../../../src/components/Shared/EditedIndicator';
import { formatDate } from '../../../src/utils/timeFormat';

describe('EditedIndicator Component', () => {
  it('renders nothing for a post that was never edited (AC-16)', () => {
    const { container: whenNull } = render(<EditedIndicator editedAt={null} />);
    const { container: whenMissing } = render(<EditedIndicator />);

    expect(whenNull).toBeEmptyDOMElement();
    expect(whenMissing).toBeEmptyDOMElement();
  });

  it('renders "Edited {date}" with the full timestamp as a tooltip when edited (AC-16)', () => {
    const editedAt = '2026-11-30T10:15:00.000Z';
    render(<EditedIndicator editedAt={editedAt} />);

    const indicator = screen.getByText(`Edited ${formatDate(editedAt)}`);
    expect(indicator).toHaveAttribute('title', new Date(editedAt).toLocaleString());
  });

  it('does not use wording that existing tests query for', () => {
    render(<EditedIndicator editedAt="2026-11-30T10:15:00.000Z" />);

    expect(screen.queryByText(/asked|posted by|answered by/i)).not.toBeInTheDocument();
  });
});
