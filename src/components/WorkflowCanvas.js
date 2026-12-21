import React, { useState, useRef, useMemo } from 'react';
import {
  NODE_DIMENSIONS,
  METHOD_COLOR_MAP,
  createNode,
  createEdge,
  createExampleWorkflow,
  createAuthTemplateWorkflow,
  createWorkflowFromCollection,
  autoLayoutWorkflow,
  runWorkflowGraph,
  exportWorkflowMermaid,
  buildWorkflowSvg,
  renderWorkflowPngBlob,
} from '../utils/workflowEngine';
import { getAllCollectionRequests } from '../utils/collectionTree';
import './WorkflowCanvas.css';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function WorkflowCanvas({
  workflow,
  collections = [],
  activeEnv,
  executeRequest,
  onChangeWorkflow,
  onToast,
}) {
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [connectingFrom, setConnectingFrom] = useState(null); // { nodeId, port }
  const [zoom, setZoom] = useState(1);
  const [running, setRunning] = useState(false);
  const [runState, setRunState] = useState(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const abortRef = useRef(null);
  const dragRef = useRef(null);

  const allCollectionReqs = useMemo(() => {
    const out = [];
    (collections || []).forEach((col) => {
      getAllCollectionRequests(col).forEach(({ req, folderPath }) => {
        const prefix = folderPath.length ? `${col.name} / ${folderPath.join(' / ')}` : col.name;
        out.push({ colId: col.id, req, label: `[${req.method}] ${prefix} › ${req.name}` });
      });
    });
    return out;
  }, [collections]);

  if (!workflow) {
    return (
      <div className="apt-resp-empty">
        <p>Select or create a Workflow from the left sidebar to begin.</p>
      </div>
    );
  }

  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) || null : null;

  const isFreshStarter = nodes.length === 1 && nodes[0].type === 'start' && edges.length === 0;

  const patchWorkflow = (next) => {
    onChangeWorkflow({
      ...workflow,
      ...next,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateNode = (nodeId, updater) => {
    patchWorkflow({
      nodes: nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    });
  };

  const addBlock = (type) => {
    const last = nodes[nodes.length - 1];
    const x = last ? last.x + 330 : 320;
    const y = last ? last.y : 120;
    const nextNode = createNode(type, x, y);
    const nextEdges = [...edges];
    if (last) {
      const port = last.type === 'http' ? 'success' : last.type === 'evaluate' ? 'pass' : 'out';
      nextEdges.push(createEdge(last.id, nextNode.id, port));
    }
    patchWorkflow({ nodes: [...nodes, nextNode], edges: nextEdges });
    setSelectedNodeId(nextNode.id);
    setAddMenuOpen(false);
  };

  const deleteNode = (nodeId) => {
    const target = nodeById.get(nodeId);
    if (!target || target.type === 'start') return;
    patchWorkflow({
      nodes: nodes.filter((n) => n.id !== nodeId),
      edges: edges.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId),
    });
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  const removeEdge = (edgeId) => {
    patchWorkflow({ edges: edges.filter((e) => e.id !== edgeId) });
  };

  const handleCompleteConnect = (toNodeId) => {
    if (!connectingFrom || connectingFrom.nodeId === toNodeId) {
      setConnectingFrom(null);
      return;
    }
    const exists = edges.some(
      (e) =>
        e.fromNodeId === connectingFrom.nodeId &&
        e.fromPort === connectingFrom.port &&
        e.toNodeId === toNodeId
    );
    if (!exists) {
      patchWorkflow({
        edges: [...edges, createEdge(connectingFrom.nodeId, toNodeId, connectingFrom.port)],
      });
    }
    setConnectingFrom(null);
  };

  const onNodeMouseDown = (e, node) => {
    if (e.target.closest('button, input, select, textarea')) return;
    e.stopPropagation();
    setSelectedNodeId(node.id);

    dragRef.current = {
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };

    const onMove = (ev) => {
      if (!dragRef.current) return;
      const dx = (ev.clientX - dragRef.current.startX) / zoom;
      const dy = (ev.clientY - dragRef.current.startY) / zoom;
      const nx = Math.max(16, Math.round((dragRef.current.origX + dx) / 10) * 10);
      const ny = Math.max(16, Math.round((dragRef.current.origY + dy) / 10) * 10);
      updateNode(dragRef.current.nodeId, (n) => ({ ...n, x: nx, y: ny }));
    };

    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const handleLoadExample = () => {
    const sample = createExampleWorkflow(workflow.name === 'New Flow' ? 'API Echo Verification Flow' : workflow.name);
    patchWorkflow({ name: sample.name, nodes: sample.nodes, edges: sample.edges });
    setRunState(null);
    onToast?.('Loaded HTTP API example workflow');
  };

  const handleLoadAuthTemplate = () => {
    const tpl = createAuthTemplateWorkflow(workflow.name === 'New Flow' ? 'Auth → API Workflow' : workflow.name);
    patchWorkflow({ name: tpl.name, nodes: tpl.nodes, edges: tpl.edges });
    setRunState(null);
    onToast?.('Loaded Auth → Protected API workflow template');
  };

  const handleGenerateFromCollection = (col) => {
    const generated = createWorkflowFromCollection(col);
    patchWorkflow({ name: generated.name, nodes: generated.nodes, edges: generated.edges });
    setColPickerOpen(false);
    setRunState(null);
    onToast?.(`Created workflow from "${col.name}"`);
  };

  const handleAutoLayout = () => {
    const laidOut = autoLayoutWorkflow(workflow);
    patchWorkflow({ nodes: laidOut.nodes });
  };

  const handleRunFlow = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setRunState(null);

    const envVars = {};
    (activeEnv?.vars || []).forEach((v) => {
      if (v.key) envVars[v.key] = v.value ?? '';
    });

    try {
      const finalState = await runWorkflowGraph({
        workflow,
        executeRequest,
        envVars,
        onUpdate: (st) => setRunState(st),
        signal: controller.signal,
      });
      setRunState(finalState);
      onToast?.(
        finalState.status === 'passed'
          ? `Workflow PASSED (${finalState.summary.totalRequests} requests · ${finalState.summary.passedTests} tests ok)`
          : finalState.status === 'aborted'
          ? 'Workflow stopped'
          : `Workflow finished with failures (${finalState.summary.failedTests} failed)`
      );
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const getThemeMode = () =>
    typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-theme-mode') || 'dark'
      : 'dark';

  const handleExportPng = async () => {
    setExporting(true);
    try {
      const blob = await renderWorkflowPngBlob(workflow, runState, {
        themeMode: getThemeMode(),
        envName: activeEnv?.name || 'No Environment',
        scale: 2,
      });
      const slug = (workflow.name || 'workflow').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBlob(blob, `${slug}-workflow.png`);
      onToast?.('Exported high-res 2x PNG image');
    } catch (err) {
      onToast?.(`PNG export failed: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleCopyPng = async () => {
    setExporting(true);
    try {
      const blob = await renderWorkflowPngBlob(workflow, runState, {
        themeMode: getThemeMode(),
        envName: activeEnv?.name || 'No Environment',
        scale: 2,
      });
      if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        onToast?.('Workflow PNG copied to clipboard — paste into Slack/Jira/Docs!');
      } else {
        const slug = (workflow.name || 'workflow').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        downloadBlob(blob, `${slug}-workflow.png`);
        onToast?.('Downloaded PNG (clipboard image API unavailable)');
      }
    } catch (err) {
      onToast?.(`Copy PNG failed: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSvg = () => {
    const { svg } = buildWorkflowSvg(workflow, runState, {
      themeMode: getThemeMode(),
      envName: activeEnv?.name || 'No Environment',
    });
    const slug = (workflow.name || 'workflow').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}-workflow.svg`);
    onToast?.('Exported SVG diagram');
  };

  const handleCopyMermaid = () => {
    navigator.clipboard.writeText(exportWorkflowMermaid(workflow));
    onToast?.('Copied Mermaid flowchart code');
  };

  // Compute canvas dimensions to contain all nodes comfortably
  const canvasBounds = useMemo(() => {
    let maxX = 1100;
    let maxY = 560;
    nodes.forEach((n) => {
      const dim = NODE_DIMENSIONS[n.type] || { width: 250, height: 140 };
      maxX = Math.max(maxX, n.x + dim.width + 260);
      maxY = Math.max(maxY, n.y + dim.height + 200);
    });
    return { width: maxX, height: maxY };
  }, [nodes]);

  return (
    <div className="wf-wrap">
      {/* Top Toolbar */}
      <div className="wf-toolbar">
        <div className="wf-toolbar-left">
          <input
            aria-label="Workflow name"
            className="wf-title-input"
            value={workflow.name}
            onChange={(e) => patchWorkflow({ name: e.target.value })}
            placeholder="Workflow name..."
          />
          {runState?.status && runState.status !== 'running' && (
            <span className={`wf-run-pill wf-run-pill--${runState.status}`}>
              {runState.status === 'passed' ? '✓ PASSED' : runState.status === 'failed' ? '✕ FAILED' : 'STOPPED'}
            </span>
          )}
        </div>

        <div className="wf-toolbar-right">
          {running ? (
            <button type="button" className="apt-lt-stop-btn" onClick={() => abortRef.current?.abort()}>
              ■ Stop
            </button>
          ) : (
            <button type="button" className="apt-lt-run-btn" onClick={handleRunFlow}>
              ▶ Run Flow
            </button>
          )}

          {/* Add block menu */}
          <div className="wf-dd-wrap">
            <button
              type="button"
              className="apt-copy-btn"
              onClick={() => { setAddMenuOpen((s) => !s); setColPickerOpen(false); }}
            >
              + Add Block ▾
            </button>
            {addMenuOpen && (
              <div className="wf-dd-menu">
                <button type="button" onClick={() => addBlock('http')}>🌐 HTTP Request</button>
                <button type="button" onClick={() => addBlock('evaluate')}>✓ Evaluate / Assert</button>
                <button type="button" onClick={() => addBlock('delay')}>⏱ Delay / Wait</button>
                <button type="button" onClick={() => addBlock('display')}>📋 Display / Note</button>
              </div>
            )}
          </div>

          {/* Create from collection menu */}
          <div className="wf-dd-wrap">
            <button
              type="button"
              className="apt-copy-btn"
              onClick={() => { setColPickerOpen((s) => !s); setAddMenuOpen(false); }}
            >
              From Collection ▾
            </button>
            {colPickerOpen && (
              <div className="wf-dd-menu">
                {collections.length === 0 ? (
                  <div className="wf-dd-empty">No collections yet</div>
                ) : (
                  collections.map((c) => (
                    <button key={c.id} type="button" onClick={() => handleGenerateFromCollection(c)}>
                      📦 {c.name}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button type="button" className="apt-copy-btn" onClick={handleAutoLayout} title="Auto-align blocks">
            Auto Layout
          </button>

          <div className="wf-zoom">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))}>−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))}>+</button>
          </div>

          <button
            type="button"
            className="wf-export-btn"
            disabled={exporting}
            onClick={handleExportPng}
            title="Export high-resolution 2x PNG image of this workflow"
          >
            📷 Export PNG
          </button>
          <button
            type="button"
            className="apt-copy-btn"
            disabled={exporting}
            onClick={handleCopyPng}
            title="Copy high-res PNG to clipboard"
          >
            Copy PNG
          </button>
          <button type="button" className="apt-copy-btn" onClick={handleExportSvg} title="Download vector SVG">
            SVG
          </button>
          <button type="button" className="apt-copy-btn" onClick={handleCopyMermaid} title="Copy Mermaid code">
            Mermaid
          </button>
        </div>
      </div>

      {/* Main Split: Dotted Canvas + Selected Node Inspector */}
      <div className="wf-workspace">
        <div
          className="wf-canvas-scroll"
          onClick={() => {
            setSelectedNodeId(null);
            setConnectingFrom(null);
            setAddMenuOpen(false);
            setColPickerOpen(false);
          }}
        >
          <div
            className="wf-canvas"
            style={{
              width: canvasBounds.width,
              height: canvasBounds.height,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG Edges Layer */}
            <svg className="wf-edges-svg" width={canvasBounds.width} height={canvasBounds.height}>
              {edges.map((e) => {
                const from = nodeById.get(e.fromNodeId);
                const to = nodeById.get(e.toNodeId);
                if (!from || !to) return null;
                const fDim = NODE_DIMENSIONS[from.type] || { width: 240, height: 120 };
                const tDim = NODE_DIMENSIONS[to.type] || { width: 240, height: 120 };

                const x1 = from.x + fDim.width;
                const y1 = from.y + (e.fromPort === 'fail' ? fDim.height * 0.68 : fDim.height * 0.45);
                const x2 = to.x;
                const y2 = to.y + tDim.height * 0.45;
                const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);

                const eState = runState?.edges?.[e.id];
                const stroke =
                  eState === 'pass'
                    ? '#34d399'
                    : eState === 'fail'
                    ? '#f87171'
                    : e.fromPort === 'fail'
                    ? '#f87171'
                    : '#64748b';

                return (
                  <g
                    key={e.id}
                    className="wf-edge-group"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      removeEdge(e.id);
                    }}
                  >
                    <title>Click to disconnect</title>
                    <path
                      d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="12"
                    />
                    <path
                      d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth="2.2"
                    />
                  </g>
                );
              })}

              {/* Starter onboarding branches when flow only has Start */}
              {isFreshStarter && (() => {
                const s = nodes[0];
                const x1 = s.x + NODE_DIMENSIONS.start.width;
                const y1 = s.y + 52;
                const targets = [
                  { y: s.y - 36, color: '#60a5fa' },
                  { y: s.y + 18, color: '#e8955f' },
                  { y: s.y + 72, color: '#34d399' },
                  { y: s.y + 126, color: '#a78bfa' },
                ];
                return targets.map((t, idx) => (
                  <path
                    key={idx}
                    d={`M ${x1} ${y1} C ${x1 + 52} ${y1}, ${x1 + 36} ${t.y}, ${x1 + 92} ${t.y}`}
                    fill="none"
                    stroke={t.color}
                    strokeOpacity="0.65"
                    strokeWidth="2"
                  />
                ));
              })()}
            </svg>

            {/* Starter quick-launch cards (matching Postman Flows empty canvas) */}
            {isFreshStarter && (
              <div
                className="wf-starter-cards"
                style={{ left: nodes[0].x + NODE_DIMENSIONS.start.width + 92, top: nodes[0].y - 56 }}
                onClick={(e) => e.stopPropagation()}
              >
                <button type="button" className="wf-starter-btn wf-starter-btn--blue" onClick={() => addBlock('http')}>
                  + Add HTTP block
                </button>
                <button type="button" className="wf-starter-btn wf-starter-btn--warm" onClick={handleLoadExample}>
                  HTTP API example
                </button>
                <button
                  type="button"
                  className="wf-starter-btn wf-starter-btn--green"
                  onClick={() => {
                    if (collections.length === 1) handleGenerateFromCollection(collections[0]);
                    else setColPickerOpen(true);
                  }}
                >
                  Create from collection
                </button>
                <button type="button" className="wf-starter-btn wf-starter-btn--purple" onClick={handleLoadAuthTemplate}>
                  Auth → API template
                </button>
              </div>
            )}

            {/* Node Cards */}
            {nodes.map((node) => {
              const dim = NODE_DIMENSIONS[node.type] || { width: 240, height: 120 };
              const ns = runState?.nodes?.[node.id];
              const isSelected = selectedNodeId === node.id;

              return (
                <div
                  key={node.id}
                  className={`wf-node wf-node--${node.type} ${isSelected ? 'selected' : ''} ${ns?.status ? `wf-node--${ns.status}` : ''}`}
                  style={{ left: node.x, top: node.y, width: dim.width, minHeight: dim.height }}
                  onMouseDown={(e) => onNodeMouseDown(e, node)}
                >
                  {/* Input Port (for all non-start nodes) */}
                  {node.type !== 'start' && (
                    <button
                      type="button"
                      className={`wf-port wf-port--in ${connectingFrom ? 'wf-port--target' : ''}`}
                      title="Connect edge here"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCompleteConnect(node.id);
                      }}
                    />
                  )}

                  {/* Card Header */}
                  <div className="wf-node-head">
                    <span className="wf-node-title">{node.title}</span>
                    <div className="wf-node-head-right">
                      {ns?.status && (
                        <span className={`wf-node-status wf-node-status--${ns.status}`}>
                          {ns.status === 'running' ? '…' : ns.status === 'pass' ? '✓' : '✕'}
                        </span>
                      )}
                      {node.type !== 'start' && (
                        <button
                          type="button"
                          className="wf-node-del"
                          title="Delete block"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNode(node.id);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="wf-node-body">
                    {node.type === 'start' && (
                      <>
                        <div className="wf-node-meta">Trigger: {node.config?.trigger || 'Manual'}</div>
                        <div className="wf-node-meta">
                          {(node.config?.inputs || []).filter((i) => i.key).length > 0
                            ? `Inputs: ${node.config.inputs.filter((i) => i.key).map((i) => i.key).join(', ')}`
                            : 'Click to configure inputs'}
                        </div>
                      </>
                    )}

                    {node.type === 'http' && (
                      <>
                        <div className="wf-http-pill-row">
                          <span
                            className="wf-method-tag"
                            style={{ color: METHOD_COLOR_MAP[node.config?.method] || '#61affe' }}
                          >
                            {node.config?.method || 'GET'}
                          </span>
                          <span className="wf-http-url" title={node.config?.url}>
                            {node.config?.url || 'Configure URL…'}
                          </span>
                        </div>
                        {ns?.httpStatus ? (
                          <div className="wf-node-result">
                            <span className={ns.status === 'pass' ? 'ok' : 'err'}>
                              HTTP {ns.httpStatus}
                            </span>
                            <span>{ns.durationMs || 0} ms</span>
                          </div>
                        ) : (
                          <div className="wf-node-meta">
                            Variables extracted: {(node.config?.extractions || []).length}
                          </div>
                        )}
                      </>
                    )}

                    {node.type === 'evaluate' && (
                      <div className="wf-eval-list">
                        {(ns?.tests || node.config?.assertions || []).slice(0, 3).map((t, i) => (
                          <div key={t.id || i} className="wf-eval-row">
                            <span className={t.passed === true ? 'ok' : t.passed === false ? 'err' : ''}>
                              {t.passed === true ? '✓' : t.passed === false ? '✗' : '•'} {t.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {node.type === 'delay' && (
                      <div className="wf-node-meta">Wait {node.config?.delayMs || 1000} ms</div>
                    )}

                    {node.type === 'display' && (
                      <div className="wf-eval-list">
                        {ns?.tests?.length ? (
                          ns.tests.slice(0, 3).map((t, i) => (
                            <div key={i} className="wf-eval-row">
                              <span className={`wf-disp-badge ${t.passed ? 'ok' : 'err'}`}>
                                {t.passed ? 'PASSED' : 'FAILED'}
                              </span>
                              <span>{t.label}</span>
                            </div>
                          ))
                        ) : (
                          <div className="wf-node-meta">{node.config?.note || 'Run flow to see results'}</div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Output Ports */}
                  {node.type === 'http' ? (
                    <>
                      <button
                        type="button"
                        className={`wf-port wf-port--out wf-port--success ${connectingFrom?.nodeId === node.id && connectingFrom?.port === 'success' ? 'active' : ''}`}
                        title="Connect Success (2xx) branch"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectingFrom({ nodeId: node.id, port: 'success' });
                        }}
                      />
                      <button
                        type="button"
                        className={`wf-port wf-port--out wf-port--fail ${connectingFrom?.nodeId === node.id && connectingFrom?.port === 'fail' ? 'active' : ''}`}
                        title="Connect Fail branch"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectingFrom({ nodeId: node.id, port: 'fail' });
                        }}
                      />
                    </>
                  ) : node.type === 'evaluate' ? (
                    <>
                      <button
                        type="button"
                        className={`wf-port wf-port--out wf-port--success ${connectingFrom?.nodeId === node.id && connectingFrom?.port === 'pass' ? 'active' : ''}`}
                        title="Connect Pass branch"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectingFrom({ nodeId: node.id, port: 'pass' });
                        }}
                      />
                      <button
                        type="button"
                        className={`wf-port wf-port--out wf-port--fail ${connectingFrom?.nodeId === node.id && connectingFrom?.port === 'fail' ? 'active' : ''}`}
                        title="Connect Fail branch"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectingFrom({ nodeId: node.id, port: 'fail' });
                        }}
                      />
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`wf-port wf-port--out ${connectingFrom?.nodeId === node.id ? 'active' : ''}`}
                      title="Click then click another block's left port to connect"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConnectingFrom({ nodeId: node.id, port: 'out' });
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Block Inspector Drawer (when a block is selected) */}
        {selectedNode && (
          <aside className="wf-inspector" aria-label="Block Inspector">
            <div className="wf-insp-head">
              <span>{selectedNode.type.toUpperCase()} Block</span>
              <button type="button" onClick={() => setSelectedNodeId(null)}>✕</button>
            </div>

            <div className="wf-insp-body">
              <label className="wf-insp-field">
                <span>Block Title</span>
                <input
                  value={selectedNode.title}
                  onChange={(e) =>
                    updateNode(selectedNode.id, (n) => ({ ...n, title: e.target.value }))
                  }
                />
              </label>

              {selectedNode.type === 'start' && (
                <div className="wf-insp-section">
                  <div className="wf-insp-sub">Flow Input Variables</div>
                  {(selectedNode.config?.inputs || []).map((inp, idx) => (
                    <div key={idx} className="wf-insp-pair">
                      <input
                        placeholder="var_name"
                        value={inp.key}
                        onChange={(e) => {
                          const next = [...(selectedNode.config.inputs || [])];
                          next[idx] = { ...next[idx], key: e.target.value };
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, inputs: next } }));
                        }}
                      />
                      <input
                        placeholder="value"
                        value={inp.value}
                        onChange={(e) => {
                          const next = [...(selectedNode.config.inputs || [])];
                          next[idx] = { ...next[idx], value: e.target.value };
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, inputs: next } }));
                        }}
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    className="apt-copy-btn"
                    onClick={() =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, inputs: [...(n.config.inputs || []), { key: '', value: '' }] },
                      }))
                    }
                  >
                    + Add Input
                  </button>
                </div>
              )}

              {selectedNode.type === 'http' && (
                <>
                  {allCollectionReqs.length > 0 && (
                    <label className="wf-insp-field">
                      <span>Load from Collection Request</span>
                      <select
                        value={selectedNode.config?.requestId || ''}
                        onChange={(e) => {
                          const hit = allCollectionReqs.find((x) => x.req.id === e.target.value);
                          if (!hit) return;
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            title: hit.req.name,
                            config: {
                              ...n.config,
                              collectionId: hit.colId,
                              requestId: hit.req.id,
                              method: hit.req.method || 'GET',
                              url: hit.req.url || '',
                              bodyRaw: hit.req.bodyRaw || '',
                              authType: hit.req.authType || 'none',
                              bearerToken: hit.req.bearerToken || '',
                              headers: hit.req.headers || [],
                            },
                          }));
                        }}
                      >
                        <option value="">Custom request…</option>
                        {allCollectionReqs.map((item) => (
                          <option key={item.req.id} value={item.req.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="wf-insp-row">
                    <label className="wf-insp-field" style={{ width: 92 }}>
                      <span>Method</span>
                      <select
                        value={selectedNode.config?.method || 'GET'}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            config: { ...n.config, method: e.target.value },
                          }))
                        }
                      >
                        {Object.keys(METHOD_COLOR_MAP).map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label className="wf-insp-field" style={{ flex: 1 }}>
                      <span>URL (supports {'{{var}}'})</span>
                      <input
                        value={selectedNode.config?.url || ''}
                        onChange={(e) =>
                          updateNode(selectedNode.id, (n) => ({
                            ...n,
                            config: { ...n.config, url: e.target.value },
                          }))
                        }
                      />
                    </label>
                  </div>

                  <label className="wf-insp-field">
                    <span>Body (JSON / Raw)</span>
                    <textarea
                      rows={4}
                      value={selectedNode.config?.bodyRaw || ''}
                      onChange={(e) =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: { ...n.config, bodyRaw: e.target.value },
                        }))
                      }
                    />
                  </label>

                  <div className="wf-insp-section">
                    <div className="wf-insp-sub">Extract Response Values → Variables</div>
                    {(selectedNode.config?.extractions || []).map((ex, idx) => (
                      <div key={idx} className="wf-insp-pair">
                        <input
                          placeholder="varName"
                          value={ex.varName}
                          onChange={(e) => {
                            const next = [...(selectedNode.config.extractions || [])];
                            next[idx] = { ...next[idx], varName: e.target.value };
                            updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, extractions: next } }));
                          }}
                        />
                        <input
                          placeholder="$.data.token"
                          value={ex.jsonPath}
                          onChange={(e) => {
                            const next = [...(selectedNode.config.extractions || [])];
                            next[idx] = { ...next[idx], jsonPath: e.target.value };
                            updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, extractions: next } }));
                          }}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="apt-copy-btn"
                      onClick={() =>
                        updateNode(selectedNode.id, (n) => ({
                          ...n,
                          config: {
                            ...n.config,
                            extractions: [...(n.config.extractions || []), { varName: '', jsonPath: '$.' }],
                          },
                        }))
                      }
                    >
                      + Extract JSON Path
                    </button>
                  </div>

                  {runState?.nodes?.[selectedNode.id]?.output && (
                    <div className="wf-insp-section">
                      <div className="wf-insp-sub">Last Response Preview</div>
                      <pre className="wf-insp-out">{runState.nodes[selectedNode.id].output}</pre>
                    </div>
                  )}
                </>
              )}

              {selectedNode.type === 'evaluate' && (
                <div className="wf-insp-section">
                  <div className="wf-insp-sub">QA Assertions</div>
                  {(selectedNode.config?.assertions || []).map((as, idx) => (
                    <div key={as.id || idx} className="wf-insp-assert">
                      <input
                        placeholder="Assertion label"
                        value={as.label}
                        onChange={(e) => {
                          const next = [...(selectedNode.config.assertions || [])];
                          next[idx] = { ...next[idx], label: e.target.value };
                          updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, assertions: next } }));
                        }}
                      />
                      <div className="wf-insp-pair">
                        <select
                          value={as.kind}
                          onChange={(e) => {
                            const next = [...(selectedNode.config.assertions || [])];
                            next[idx] = { ...next[idx], kind: e.target.value };
                            updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, assertions: next } }));
                          }}
                        >
                          <option value="status">Status equals</option>
                          <option value="status2xx">Status is 2xx</option>
                          <option value="latency">Latency ≤ ms</option>
                          <option value="contains">Body contains</option>
                          <option value="jsonPath">JSON Path equals</option>
                        </select>
                        <input
                          placeholder="Expected"
                          value={as.expected}
                          onChange={(e) => {
                            const next = [...(selectedNode.config.assertions || [])];
                            next[idx] = { ...next[idx], expected: e.target.value };
                            updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, assertions: next } }));
                          }}
                        />
                      </div>
                      {as.kind === 'jsonPath' && (
                        <input
                          placeholder="$.data.status"
                          value={as.path || ''}
                          onChange={(e) => {
                            const next = [...(selectedNode.config.assertions || [])];
                            next[idx] = { ...next[idx], path: e.target.value };
                            updateNode(selectedNode.id, (n) => ({ ...n, config: { ...n.config, assertions: next } }));
                          }}
                        />
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    className="apt-copy-btn"
                    onClick={() =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: {
                          ...n.config,
                          assertions: [
                            ...(n.config.assertions || []),
                            { id: `as_${Date.now()}`, label: 'Status is 200', kind: 'status', expected: '200', path: '' },
                          ],
                        },
                      }))
                    }
                  >
                    + Add Assertion
                  </button>
                </div>
              )}

              {selectedNode.type === 'delay' && (
                <label className="wf-insp-field">
                  <span>Delay Duration (ms)</span>
                  <input
                    type="number"
                    min="0"
                    max="30000"
                    value={selectedNode.config?.delayMs ?? 1000}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, delayMs: Math.max(0, parseInt(e.target.value, 10) || 0) },
                      }))
                    }
                  />
                </label>
              )}

              {selectedNode.type === 'display' && (
                <label className="wf-insp-field">
                  <span>Note / Summary Annotation</span>
                  <textarea
                    rows={3}
                    value={selectedNode.config?.note || ''}
                    onChange={(e) =>
                      updateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, note: e.target.value },
                      }))
                    }
                  />
                </label>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
