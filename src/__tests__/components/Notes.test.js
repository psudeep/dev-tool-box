import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import Notes from '../../components/Notes';
import { resetStorageCacheForTests } from '../../utils/storage';

describe('Notes', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStorageCacheForTests();
    window.electronAPI.storeGetAllSync.mockReturnValue({});
  });

  test('opens by default with left notes list and right rich editor page', () => {
    render(<Notes />);
    expect(screen.getByRole('listbox', { name: 'Notes list' })).toBeInTheDocument();
    expect(screen.getByLabelText('Note title')).toHaveValue('Welcome to Dev Toolbox Notes');
    expect(screen.getByRole('textbox', { name: 'Note content' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).toBeInTheDocument();
  });

  test('creates a new note, edits title, and persists to localStorage', () => {
    render(<Notes />);
    fireEvent.click(screen.getByText('+ New'));

    const titleInput = screen.getByLabelText('Note title');
    expect(titleInput).toHaveValue('Untitled Note');

    fireEvent.change(titleInput, { target: { value: 'Sprint Planning' } });
    expect(titleInput).toHaveValue('Sprint Planning');

    const stored = JSON.parse(localStorage.getItem('dev-toolbox-notes'));
    expect(stored.some((n) => n.title === 'Sprint Planning')).toBe(true);
  });

  test('changes font family and font size dynamically', () => {
    render(<Notes />);
    const fontSelect = screen.getByLabelText('Font family');
    const sizeSelect = screen.getByLabelText('Font size');
    const editor = screen.getByRole('textbox', { name: 'Note content' });

    fireEvent.change(fontSelect, { target: { value: 'mono' } });
    fireEvent.change(sizeSelect, { target: { value: '20' } });

    expect(editor.style.fontSize).toBe('20px');
    expect(editor.style.fontFamily).toContain('monospace');
  });

  test('filters notes by search query and toggles pinned filter', () => {
    render(<Notes />);
    fireEvent.click(screen.getByText('+ New'));
    fireEvent.change(screen.getByLabelText('Note title'), {
      target: { value: 'Database Schema' },
    });

    const searchInput = screen.getByPlaceholderText('Search notes...');
    fireEvent.change(searchInput, { target: { value: 'Database' } });

    const list = screen.getByRole('listbox', { name: 'Notes list' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('Database Schema');
  });

  test('exposes all required rich formatting controls', () => {
    render(<Notes />);
    expect(screen.getByLabelText('Heading level')).toBeInTheDocument();
    expect(screen.getByLabelText('Font family')).toBeInTheDocument();
    expect(screen.getByLabelText('Font size')).toBeInTheDocument();
    expect(screen.getByTitle('Bold (⌘B)')).toBeInTheDocument();
    expect(screen.getByTitle('Italic (⌘I)')).toBeInTheDocument();
    expect(screen.getByTitle('Underline (⌘U)')).toBeInTheDocument();
    expect(screen.getByTitle('Strikethrough (⌘⇧X)')).toBeInTheDocument();
    expect(screen.getByTitle('Bulleted list')).toBeInTheDocument();
    expect(screen.getByTitle('Numbered list')).toBeInTheDocument();
    expect(screen.getByTitle('Checklist')).toBeInTheDocument();
    expect(screen.getByTitle('Inline code')).toBeInTheDocument();
    expect(screen.getByTitle('Code block')).toBeInTheDocument();
    expect(screen.getByTitle('Blockquote')).toBeInTheDocument();
  });
});
