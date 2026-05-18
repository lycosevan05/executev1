import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { X, Send, Loader2, SlidersHorizontal, Trash2, RefreshCw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { getUserAIContext } from '@/lib/aiContext';

const ACCENT = '#c8e000';
const ACCENT_DARK = '#8ea400';
const STORAGE_KEY = 'execute_refine_chat';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const INITIAL_MESSAGE = {
  role: 'assistant',
  content: "What's on your mind about the plan? I can answer questions and help you think through changes. If you want to actually change the plan, I’ll send you back through the plan update flow so workouts, meals, My Week, and DailyLog stay synced.",
  updateRecommended: false,
};

function loadChat() {
  try {
    // Try new key first, fall back to legacy key
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('evanlog_refine_chat');
    const saved = JSON.parse(raw);
    if (saved && Date.now() - saved.timestamp < ONE_DAY_MS && saved.messages?.length > 0) {
      return saved.messages;
    }
  } catch {}
  return [INITIAL_MESSAGE];
}

function saveChat(messages) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, timestamp: Date.now() }));
  } catch {}
}

function clearChat() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

export default function RefinePlanModal({ onClose, plan }) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState(loadChat);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiCtx, setAiCtx] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    getUserAIContext({ forceRefresh: true }).then(ctx => setAiCtx(ctx)).catch(() => {});
  }, []);

  const handleDeleteChat = () => {
    clearChat();
    const fresh = [INITIAL_MESSAGE];
    setMessages(fresh);
  };

  const goToPlanUpdate = () => {
    clearChat();
    onClose?.();
    navigate('/plan?generate=true');
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg = { role: 'user', content: text, updateRecommended: false };
    const updatedMessages = [...messages, userMsg];

    setMessages(updatedMessages);
    saveChat(updatedMessages);
    setInput('');
    setLoading(true);

    const history = updatedMessages
      .map(m => `${m.role === 'user' ? 'User' : 'Coach'}: ${m.content}`)
      .join('\n');

    try {
      const result = await base44.integrations.Core.InvokeLLM({
        prompt: `You are Execute's plan refinement coach. You help the user understand and improve their plan, but you must NOT mutate or rewrite the app's active AIPlan.

${aiCtx}

CURRENT PLAN DISPLAYED IN UI:
Training: ${plan?.training || 'Not set'}
Nutrition: ${plan?.nutrition || 'Not set'}
Recovery: ${plan?.recovery || 'Not set'}

CONVERSATION:
${history}

Important product architecture:
- Execute uses the Plan Questionnaire generation as the single source of truth.
- The active master AIPlan projects WorkoutPlan, MealPlan, weekly AIPlan, DailyLog, checklist, recovery tasks, and dashboard state.
- You must not claim that you changed the plan from this chat.
- If the user asks to actually change the plan, explain the tradeoff and recommend using the plan update flow so every downstream record stays synced.
- Execute is the product name.
- If the user is only asking a question or seeking advice, answer directly.
- If the user mentions pain, injury symptoms, worsening symptoms, medical concerns, dizziness, chest pain, fainting, or severe discomfort, recommend consulting a qualified professional.
- Keep responses specific, practical, and non-medical.
- Use "guidance", "suggestion", or "recommendation". Do not diagnose or treat.

Return JSON:
{
  "message": "1-4 sentence response to the user",
  "update_recommended": boolean,
  "reason": "brief reason why a full plan update is or is not needed"
}`,
        response_json_schema: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            update_recommended: { type: 'boolean' },
            reason: { type: 'string' },
          },
          required: ['message', 'update_recommended'],
        },
      });

      const needsUpdate = Boolean(result?.update_recommended);

      const assistantMsg = {
        role: 'assistant',
        content: needsUpdate
          ? `${result.message}\n\nTo keep your workouts, meals, My Week, recovery tasks, and DailyLog aligned, make this as a full plan update instead of a partial chat edit.`
          : result.message,
        updateRecommended: needsUpdate,
      };

      const finalMessages = [...updatedMessages, assistantMsg];
      setMessages(finalMessages);
      saveChat(finalMessages);
    } catch (err) {
      console.warn('[RefinePlanModal] AI response failed', err);

      const assistantMsg = {
        role: 'assistant',
        content: 'I could not process that request right now. If you want to change the plan, use the plan update flow so the full app stays synced.',
        updateRecommended: true,
      };

      const finalMessages = [...updatedMessages, assistantMsg];
      setMessages(finalMessages);
      saveChat(finalMessages);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const modal = (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        background: '#f6f2e8',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '48px 20px 16px',
          borderBottom: '1px solid #e8e1d4',
          background: 'rgba(251,248,241,0.97)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SlidersHorizontal size={15} style={{ color: ACCENT_DARK }} />
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: '#141613', margin: 0 }}>
              Refine Your Plan
            </h2>
            <p style={{ fontSize: 12, color: '#91968e', margin: 0 }}>
              Ask questions or start a full plan update
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={handleDeleteChat}
            title="Clear chat history"
            style={{
              height: 36,
              borderRadius: 12,
              border: '1px solid #e8e1d4',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              gap: 6,
              padding: '0 12px',
            }}
          >
            <Trash2 size={13} style={{ color: '#b05a3a' }} />
            <span style={{ fontSize: 11, fontWeight: 600, color: '#b05a3a' }}>Clear chat</span>
          </button>

          <button
            onClick={onClose}
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              border: '1px solid #e8e1d4',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} style={{ color: '#5d635d' }} />
          </button>
        </div>
      </div>

      <div
        style={{
          margin: '12px 20px 0',
          padding: 12,
          borderRadius: 16,
          background: 'rgba(200,224,0,0.1)',
          border: '1px solid rgba(142,164,0,0.22)',
        }}
      >
        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: '#5d635d' }}>
          This chat can help you think through changes. Actual plan changes should go through the full plan update flow so training, nutrition, recovery, My Week, and DailyLog stay aligned.
        </p>
        <button
          onClick={goToPlanUpdate}
          style={{
            marginTop: 10,
            height: 36,
            padding: '0 12px',
            borderRadius: 12,
            border: 'none',
            background: ACCENT,
            color: '#141613',
            fontSize: 12,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={13} />
          Update Full Plan
        </button>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {messages.map((msg, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div
              style={{
                maxWidth: '85%',
                padding: '12px 16px',
                borderRadius: msg.role === 'user' ? '20px 20px 6px 20px' : '20px 20px 20px 6px',
                fontSize: 14,
                lineHeight: 1.6,
                whiteSpace: 'pre-wrap',
                background: msg.role === 'user' ? ACCENT : '#ffffff',
                color: '#141613',
                border: msg.role === 'user' ? 'none' : '1px solid #e8e1d4',
              }}
            >
              {msg.content}

              {msg.role === 'assistant' && msg.updateRecommended && (
                <button
                  onClick={goToPlanUpdate}
                  style={{
                    marginTop: 10,
                    height: 34,
                    padding: '0 12px',
                    borderRadius: 12,
                    border: 'none',
                    background: ACCENT,
                    color: '#141613',
                    fontSize: 12,
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={13} />
                  Update Full Plan
                </button>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '20px 20px 20px 6px',
                background: '#ffffff',
                border: '1px solid #e8e1d4',
              }}
            >
              <Loader2 size={16} className="animate-spin" style={{ color: ACCENT_DARK }} />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div
        style={{
          padding: '12px 20px 24px',
          borderTop: '1px solid #e8e1d4',
          background: 'rgba(251,248,241,0.97)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question or describe what you want to change..."
            rows={1}
            style={{
              flex: 1,
              resize: 'none',
              border: '1px solid #e8e1d4',
              borderRadius: 16,
              padding: '12px 14px',
              fontSize: 14,
              background: '#ffffff',
              color: '#141613',
              outline: 'none',
              minHeight: 44,
              maxHeight: 120,
            }}
          />

          <button
            onClick={sendMessage}
            disabled={!input.trim() || loading}
            style={{
              width: 44,
              height: 44,
              borderRadius: 16,
              border: 'none',
              background: !input.trim() || loading ? '#e8e1d4' : ACCENT,
              color: '#141613',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: !input.trim() || loading ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            {loading ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
          </button>
        </div>
      </div>
    </motion.div>
  );

  return createPortal(modal, document.body);
}