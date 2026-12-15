import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import JsonFormatter from '../../components/JsonFormatter';

describe('JsonFormatter', () => {
  test('renders heading and primary action buttons', () => {
    render(<JsonFormatter />);
    expect(screen.getByText('JSON Formatter & Validator')).toBeInTheDocument();
    expect(screen.getByText('Format JSON')).toBeInTheDocument();
    expect(screen.getByText('Minify JSON')).toBeInTheDocument();
    expect(screen.getByText('Sort Keys')).toBeInTheDocument();
    expect(screen.getByText('Validate JSON')).toBeInTheDocument();
  });

  test('formats and minifies JSON accurately', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    fireEvent.change(inputEditor, { target: { value: '{"b":1,"a":2}' } });
    fireEvent.click(screen.getByText('Format JSON'));
    expect(outputEditor.value).toBe('{\n  "b": 1,\n  "a": 2\n}');

    fireEvent.click(screen.getByText('Sort Keys'));
    expect(outputEditor.value).toBe('{\n  "a": 2,\n  "b": 1\n}');

    fireEvent.click(screen.getByText('Minify JSON'));
    expect(outputEditor.value).toBe('{"b":1,"a":2}');
  });

  test('loads sample JSON and clears all', () => {
    render(<JsonFormatter />);
    fireEvent.click(screen.getByText('Simple Object'));
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');
    expect(inputEditor.value).toContain('"name":"John"');
    expect(outputEditor.value).toContain('"name": "John"');

    fireEvent.click(screen.getByText('Clear All'));
    expect(inputEditor.value).toBe('');
    expect(outputEditor.value).toBe('');
  });

  test('toggles dark mode defaulting to true', () => {
    render(<JsonFormatter />);
    const darkModeCheckbox = screen.getByLabelText('Dark Mode');
    expect(darkModeCheckbox).toBeChecked();
    fireEvent.click(darkModeCheckbox);
    expect(darkModeCheckbox).not.toBeChecked();
  });

  test('fixes single-quoted JSON payload with nested arrays and empty strings', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    const brokenPayload =
      "{'hospitalLocationId': 1, 'facilityCode': '3', 'registrationNo': 5166436, 'interfaceOrderCode': '97079cc5-37ad-4ccd-b08f-22153e39012f', 'encounterId': '', 'indentCode': 'RO', 'doctorRegistrationNo': '', 'doctorId': 2104, 'homeAddress': 'abc apartment, 127/729, Kidwai Nagar, Kanpur, Uttar Pradesh 208005, India, Kanpur, kanpur, uttar pradesh, 208005', 'drugItems': [{'genericId': '', 'itemId': 4691, 'startDate': '2026-12-15', 'endDate': '2026-12-15', 'qty': 5, 'fullOrderText': '5 Unit(s) of TELMA 40MG TAB - As directed'}], 'encodedBy': 1, 'storeId': '1602', 'discount': '12.50', 'deliveryCharge': '25.00', 'handlingFee': '10.00', 'gstAmount': '6.30', 'gstPercent': '18'}";

    fireEvent.change(inputEditor, { target: { value: brokenPayload } });
    expect(screen.getByText('Fixable JSON')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fix JSON'));

    const parsed = JSON.parse(outputEditor.value);
    expect(parsed.hospitalLocationId).toBe(1);
    expect(parsed.facilityCode).toBe('3');
    expect(parsed.encounterId).toBe('');
    expect(parsed.drugItems).toHaveLength(1);
    expect(parsed.drugItems[0].itemId).toBe(4691);
    expect(parsed.drugItems[0].fullOrderText).toBe('5 Unit(s) of TELMA 40MG TAB - As directed');
    expect(parsed.gstPercent).toBe('18');
  });

  test('fixes unquoted keys, Python literals, trailing commas, comments, and preserves URLs', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    const messy = `{
      // inline comment
      active: True,
      deleted: False,
      notes: None,
      url: 'https://example.com/api',
      quote: 'Say "hello" to John\\'s team',
      items: [1, 2, 3,],
    }`;

    fireEvent.change(inputEditor, { target: { value: messy } });
    fireEvent.click(screen.getByText('Fix JSON'));

    const parsed = JSON.parse(outputEditor.value);
    expect(parsed).toEqual({
      active: true,
      deleted: false,
      notes: null,
      url: 'https://example.com/api',
      quote: 'Say "hello" to John\'s team',
      items: [1, 2, 3],
    });
  });

  test('fixes unwrapped backslash-escaped JSON from logs', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    const escapedLog =
      '{\\"hospitalLocationId\\": 1, \\"facilityCode\\": \\"3\\", \\"msg\\": \\"He said \\\\\\"hi\\\\\\"\\"}';

    fireEvent.change(inputEditor, { target: { value: escapedLog } });
    fireEvent.click(screen.getByText('Fix JSON'));

    const parsed = JSON.parse(outputEditor.value);
    expect(parsed).toEqual({
      hospitalLocationId: 1,
      facilityCode: '3',
      msg: 'He said "hi"',
    });
  });

  test('unwraps stringified / double-encoded JSON strings', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    const stringified = '"{\\"hospitalLocationId\\": 1, \\"storeId\\": \\"1602\\"}"';

    fireEvent.change(inputEditor, { target: { value: stringified } });
    expect(screen.getByText('Escaped JSON')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fix JSON'));
    expect(JSON.parse(outputEditor.value)).toEqual({
      hospitalLocationId: 1,
      storeId: '1602',
    });
  });

  test('fixes double-escaped JSON and invalid backslash escapes like Windows paths and regexes', () => {
    render(<JsonFormatter />);
    const [inputEditor, outputEditor] = screen.getAllByTestId('codemirror-editor');

    // Double-escaped JSON
    const doubleEscaped = '{\\\\"a\\\\": 1, \\\\"b\\\\": \\\\"ok\\\\"}';
    fireEvent.change(inputEditor, { target: { value: doubleEscaped } });
    fireEvent.click(screen.getByText('Fix JSON'));
    expect(JSON.parse(outputEditor.value)).toEqual({ a: 1, b: 'ok' });

    // Invalid backslash escapes inside string values (\u without 4 hex, \p, \d)
    const winPathAndRegex = '{"path": "C:\\users\\prashant\\docs", "pattern": "\\d+\\s+\\w+"}';
    fireEvent.change(inputEditor, { target: { value: winPathAndRegex } });
    fireEvent.click(screen.getByText('Fix JSON'));
    expect(JSON.parse(outputEditor.value)).toEqual({
      path: 'C:\\users\\prashant\\docs',
      pattern: '\\d+\\s+\\w+',
    });
  });
});
