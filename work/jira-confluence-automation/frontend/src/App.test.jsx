import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

describe('Jira / Confluence Automation UI', () => {
  it('displays the Preview screen by default', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Issue Preview' })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Jira Issue ID')
    ).toBeInTheDocument();
  });

  it('navigates to the Confirmation screen', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmation' })
    );

    expect(
      screen.getByRole('heading', { name: 'Confirm Operation' })
    ).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('navigates to the Operation Status screen', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Operation Status' })
    );

    expect(
      screen.getByRole('heading', { name: 'Operation Status' })
    ).toBeInTheDocument();

    expect(screen.getAllByText('Pending')).toHaveLength(2);
    expect(screen.getAllByText('Succeeded')).toHaveLength(2);
    expect(screen.getAllByText('Failed')).toHaveLength(2);
    expect(screen.getAllByText('Uncertain')).toHaveLength(2);
  });

  it('returns to Preview when Cancel is selected', () => {
    render(<App />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmation' })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(
      screen.getByRole('heading', { name: 'Issue Preview' })
    ).toBeInTheDocument();
  });
});
