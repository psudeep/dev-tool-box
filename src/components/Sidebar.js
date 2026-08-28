import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import './Sidebar.css';

const tools = [
  { path: '/', name: 'Home' },
  { path: '/json-formatter', name: 'JSON Formatter' },
  { path: '/decoder', name: 'Decoder' },
  { path: '/curl-converter', name: 'cURL Converter' },
  { path: '/regex-tester', name: 'Regex Tester' },
  { path: '/color-picker', name: 'Color Picker' },
  { path: '/markdown-preview', name: 'Markdown' },
  { path: '/api-tester', name: 'API Tester' },
];

const Sidebar = () => {
  const location = useLocation();

  return (
    <nav className="topnav">
      <div className="topnav-brand">Dev Toolbox</div>
      <div className="topnav-tabs">
        {tools.map((tool) => (
          <Link
            key={tool.path}
            to={tool.path}
            className={`topnav-tab ${location.pathname === tool.path ? 'active' : ''}`}
          >
            {tool.name}
          </Link>
        ))}
      </div>
    </nav>
  );
};

export default Sidebar;
