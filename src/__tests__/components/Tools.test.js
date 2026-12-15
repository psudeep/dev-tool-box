import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Decoder from '../../components/Decoder';
import RegexTester from '../../components/RegexTester';
import CurlConverter from '../../components/CurlConverter';
import ColorPicker from '../../components/ColorPicker';

describe('Decoder', () => {
  test('encodes and decodes UTF-8 Base64 strings', () => {
    render(<Decoder />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    fireEvent.change(inputEditor, { target: { value: 'Hello 🚀' } });
    fireEvent.click(screen.getByText('Encode'));
    expect(outputEditor.value).toBe('SGVsbG8g8J+agA==');

    fireEvent.change(inputEditor, { target: { value: 'SGVsbG8g8J+agA==' } });
    fireEvent.click(screen.getByText('Decode'));
    expect(outputEditor.value).toBe('Hello 🚀');
  });

  test('loads and decodes sample JWT token cleanly', () => {
    render(<Decoder />);
    fireEvent.click(screen.getByText('Sample JWT Token'));
    expect(screen.getByText('JWT Breakdown')).toBeInTheDocument();
    expect(screen.getByText('alg: HS256')).toBeInTheDocument();
  });
});

describe('RegexTester', () => {
  test('safely highlights multiple matches without HTML injection', () => {
    const { container } = render(<RegexTester />);
    const patternInput = screen.getByPlaceholderText(/Enter regex pattern/i);
    const [testEditor] = screen.getAllByTestId('codemirror-editor');

    fireEvent.change(patternInput, { target: { value: 'foo' } });
    fireEvent.change(testEditor, { target: { value: '<b>foo</b> and foo!' } });

    const marks = container.querySelectorAll('mark.regex-mark');
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe('foo');
    expect(marks[1].textContent).toBe('foo');
    // Ensure <b> was rendered as text, not raw HTML element
    expect(container.querySelector('.regex-highlight-box b')).toBeNull();
  });
});

describe('CurlConverter', () => {
  test('parses multiline cURL with colons in header values', () => {
    render(<CurlConverter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    fireEvent.change(inputEditor, {
      target: {
        value:
          'curl https://api.example.com/items \\\n  -H "Referer: https://app.example.com:8080/page" \\\n  -d \'{"ok":true}\'',
      },
    });

    expect(outputEditor.value).toContain('"method": "POST"');
    expect(outputEditor.value).toContain('"Referer": "https://app.example.com:8080/page"');
  });
});

describe('ColorPicker', () => {
  test('allows typing manual HEX color smoothly and updates formats', () => {
    render(<ColorPicker />);
    const hexInput = screen.getByLabelText(/Manual HEX Input/i);

    fireEvent.change(hexInput, { target: { value: '#0' } });
    expect(hexInput.value).toBe('#0');

    fireEvent.change(hexInput, { target: { value: '#00ff88' } });
    expect(screen.getByDisplayValue('rgb(0, 255, 136)')).toBeInTheDocument();
  });
});
