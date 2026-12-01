import { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Check,
  Heart, Leaf, Lock, Menu, Moon, Plus, Send,
  ShieldCheck, Sparkles, Sun, Wind, X, Flower2, MessageCircle
} from 'lucide-react'

const API_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

const topics = [
  { id: 'periods', title: 'Periods & cycle', desc: 'Cycle changes, cramps and questions', icon: Flower2, tint: 'rose', prompt: 'I have a question about my menstrual cycle.' },
  { id: 'mental', title: 'Emotional wellbeing', desc: 'Stress, mood and feeling overwhelmed', icon: Heart, tint: 'lavender', prompt: 'I would like to talk about my emotional wellbeing.' },
  { id: 'physical', title: 'Physical health', desc: 'Understand symptoms and next steps', icon: Activity, tint: 'sage', prompt: 'I have a physical health concern and would like general guidance.' },
  { id: 'education', title: 'Body & health basics', desc: 'Learn about your body without judgement', icon: BookOpen, tint: 'sand', prompt: 'Can you explain a women’s health topic in simple language?' },
]

const starter = {
  role: 'assistant',
  content: "Hi, I'm AuraCare. This is a space to ask questions about your wellbeing without judgement. What would you like to talk about today?"
}

const REQUEST_TIMEOUT_MS = 60000 // free hosts can take ~50s to wake from sleep

function loadDark() {
  try {
    const saved = localStorage.getItem('auracare-theme')
    if (saved) return saved === 'dark'
  } catch { /* storage unavailable */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function App() {
  const [dark, setDark] = useState(loadDark)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [messages, setMessages] = useState([starter])
  const [input, setInput] = useState('')
  const [topic, setTopic] = useState('general')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showChat, setShowChat] = useState(false)
  const [mode, setMode] = useState('')
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading, error])
  useEffect(() => { if (showChat) inputRef.current?.focus() }, [showChat])

  // Keep the page background (including overscroll area) in sync with the theme, and remember it.
  useEffect(() => {
    document.documentElement.style.background = dark ? '#201d20' : '#fbf7f3'
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    try { localStorage.setItem('auracare-theme', dark ? 'dark' : 'light') } catch { /* ignore */ }
  }, [dark])

  // Chat dialog: lock page scroll behind it and close on Escape.
  useEffect(() => {
    if (!showChat) return
    const onKey = (e) => { if (e.key === 'Escape') setShowChat(false) }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey) }
  }, [showChat])

  const startTopic = (item) => {
    setTopic(item.id)
    setShowChat(true)
    setInput(item.prompt)
    setMobileMenu(false)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const sendMessage = async (event) => {
    event?.preventDefault()
    const text = input.trim()
    if (!text || loading) return
    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setInput('')
    setError('')
    setLoading(true)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          topic,
          // The greeting is UI-only; don't send it as part of the conversation.
          history: messages.slice(1).slice(-10).map(({ role, content }) => ({ role, content }))
        })
      })
      if (!response.ok) {
        let detail = ''
        try { const body = await response.json(); if (typeof body.detail === 'string') detail = body.detail } catch { /* not JSON */ }
        throw new Error(detail || 'The service could not respond. Please try again.')
      }
      const data = await response.json()
      setMessages(current => [...current, { role: 'assistant', content: data.reply, mode: data.mode }])
      setMode(data.mode)
    } catch (err) {
      // Put the user's message back so nothing they typed is lost.
      setMessages(current => current.slice(0, -1))
      setInput(text)
      if (err.name === 'AbortError') setError('AuraCare is taking too long to respond (the server may be waking up). Please try again in a moment.')
      else if (err instanceof TypeError) setError('Could not connect to AuraCare. Check that the Python backend is running and that FRONTEND_ORIGIN allows this site, then try again.')
      else setError(err.message)
      inputRef.current?.focus()
    } finally {
      clearTimeout(timer)
      setLoading(false)
    }
  }

  const resetChat = () => {
    setMessages([starter])
    setMode('')
    setError('')
    setTopic('general')
    setInput('')
  }

  return (
    <div className={dark ? 'app dark' : 'app'}>
      <header className="topbar">
        <a className="brand" href="#home" onClick={() => setShowChat(false)}>
          <span className="brand-mark"><Flower2 size={21} strokeWidth={1.8}/></span>
          <span>Aura<span className="brand-light">Care</span><small>WELLNESS, WITHIN REACH</small></span>
        </a>
        <nav className={mobileMenu ? 'nav open' : 'nav'}>
          <a href="#how" onClick={() => setMobileMenu(false)}>How it works</a>
          <a href="#explore" onClick={() => setMobileMenu(false)}>Explore topics</a>
          <a href="#care" onClick={() => setMobileMenu(false)}>Your wellbeing</a>
        </nav>
        <div className="nav-actions">
          <button className="icon-btn theme-toggle" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button>
          <button className="nav-cta" onClick={() => { setShowChat(true); setMobileMenu(false) }}>Talk to AuraCare <ArrowUpRight size={16}/></button>
          <button className="icon-btn menu-btn" aria-label={mobileMenu ? 'Close menu' : 'Open menu'} aria-expanded={mobileMenu} onClick={() => setMobileMenu(!mobileMenu)}>{mobileMenu ? <X/> : <Menu/>}</button>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot"/> A GENTLER WAY TO UNDERSTAND YOUR HEALTH</div>
            <h1>Your health.<br/><em>Your questions.</em><br/>A space to feel heard.</h1>
            <p className="hero-sub">A supportive place to explore women's health, understand your cycle, and talk through the things that are hard to ask out loud.</p>
            <div className="hero-actions">
              <button className="primary-btn" onClick={() => setShowChat(true)}>Start a conversation <ArrowRight size={17}/></button>
              <a className="text-link" href="#explore">Explore topics <ArrowDown size={15}/></a>
            </div>
            <div className="trust-row">
              <span><ShieldCheck size={16}/> No judgement</span>
              <i/>
              <span><Lock size={15}/> Privacy-minded</span>
              <i/>
              <span><Heart size={15}/> Here to support</span>
            </div>
          </div>
          <div className="hero-art">
            <div className="art-glow"/>
            <div className="orbit orbit-one"/>
            <div className="orbit orbit-two"/>
            <div className="flower-art"><Flower2 size={180} strokeWidth={0.75}/></div>
            <div className="art-note note-top"><span className="note-icon rose"><Heart size={16}/></span><span><b>Listen to your body</b><small>Your questions matter.</small></span></div>
            <div className="art-note note-bottom"><span className="note-icon sage"><Leaf size={17}/></span><span><b>Learn at your pace</b><small>One step at a time.</small></span></div>
            <div className="art-caption">A LITTLE MORE CARE, EVERY DAY <span>✳</span></div>
          </div>
          <div className="hero-bottom"><span>01 / A MORE OPEN CONVERSATION</span><span>SCROLL TO EXPLORE ↓</span></div>
        </section>

        <section className="intro-strip" id="care">
          <div className="strip-symbol"><Sparkles size={22}/></div>
          <p><strong>You don't need to have the perfect words.</strong> Start with what's on your mind. We'll take it one question at a time.</p>
          <button onClick={() => setShowChat(true)}>Let's talk <ArrowUpRight size={16}/></button>
        </section>

        <section className="topics-section section-wrap" id="explore">
          <div className="section-heading">
            <div><div className="eyebrow">A SPACE FOR EVERY QUESTION</div><h2>What’s on your <em>mind?</em></h2></div>
            <p>From everyday cycle questions to emotional ups and downs, begin wherever feels right.</p>
          </div>
          <div className="topic-grid">
            {topics.map((item, index) => {
              const Icon = item.icon
              return <button className="topic-card" key={item.id} onClick={() => startTopic(item)}>
                <div className={`topic-icon ${item.tint}`}><Icon size={23} strokeWidth={1.7}/></div>
                <span className="topic-number">0{index + 1}</span>
                <h3>{item.title}</h3><p>{item.desc}</p>
                <span className="card-arrow"><ArrowUpRight size={18}/></span>
              </button>
            })}
          </div>
        </section>

        <section className="quote-band" id="how">
          <div className="quote-mark">“</div>
          <div><p>Understanding your health should feel less like searching in the dark — and more like having a place to begin.</p><span>THE AURACARE APPROACH</span></div>
          <div className="quote-flower"><Flower2 size={104} strokeWidth={0.8}/></div>
        </section>

        <section className="how-section section-wrap">
          <div className="section-heading centered"><div className="eyebrow">SIMPLE BY DESIGN</div><h2>A little space.<br/><em>A clearer next step.</em></h2><p>No complicated forms. No judgement. Just a place to start.</p></div>
          <div className="steps">
            <div className="step"><span>01</span><div className="step-icon"><MessageCircle/></div><h3>Share what’s going on</h3><p>Ask in your own words. You can start small and share only what you're comfortable sharing.</p></div>
            <div className="step"><span>02</span><div className="step-icon"><Wind/></div><h3>Explore clear information</h3><p>Get approachable, general health education and questions you may want to ask a professional.</p></div>
            <div className="step"><span>03</span><div className="step-icon"><Leaf/></div><h3>Choose your next step</h3><p>Understand when self-care may help and when a qualified professional should be involved.</p></div>
          </div>
        </section>

        <section className="care-panel section-wrap">
          <div className="care-copy"><div className="eyebrow">CARE THAT PUTS YOU FIRST</div><h2>Supportive, not<br/><em>a substitute for care.</em></h2><p>AuraCare is designed to make health information easier to approach. It doesn't diagnose, prescribe, or replace a doctor, gynaecologist, therapist, or emergency service.</p><button className="outline-btn" onClick={() => setShowChat(true)}>Ask your question <ArrowRight size={16}/></button></div>
          <div className="care-list">
            <div><span className="care-check"><Check size={15}/></span><p><b>Judgement-free conversation</b><small>Your concerns deserve to be taken seriously.</small></p></div>
            <div><span className="care-check"><Check size={15}/></span><p><b>Clear, accessible education</b><small>Understand general health topics in plain language.</small></p></div>
            <div><span className="care-check"><Check size={15}/></span><p><b>Professional care comes first</b><small>Know when a clinician or urgent service is the right next step.</small></p></div>
            <div><span className="care-check"><Check size={15}/></span><p><b>Privacy-minded by design</b><small>This starter version does not save chat transcripts.</small></p></div>
          </div>
        </section>

        <section className="closing">
          <div className="closing-flower"><Flower2 size={48} strokeWidth={1}/></div>
          <div className="eyebrow">WHENEVER YOU'RE READY</div>
          <h2>It’s okay to <em>ask.</em></h2>
          <p>Your wellbeing deserves time, attention, and care.</p>
          <button className="primary-btn" onClick={() => setShowChat(true)}>Begin a conversation <ArrowRight size={17}/></button>
        </section>
      </main>

      <footer className="footer">
        <a className="brand footer-brand" href="#home"><span className="brand-mark"><Flower2 size={19}/></span><span>Aura<span className="brand-light">Care</span><small>WELLNESS, WITHIN REACH</small></span></a>
        <p>Made with care. Built to help you begin.</p>
        <span>© 2026 AuraCare · Educational support only</span>
      </footer>

      {showChat && <div className="chat-overlay" role="dialog" aria-modal="true" aria-label="AuraCare conversation">
        <div className="chat-shell">
          <div className="chat-header">
            <div className="chat-brand"><span className="brand-mark"><Flower2 size={20}/></span><div><b>AuraCare</b><small>YOUR WELLNESS COMPANION</small></div></div>
            <div className="chat-head-actions"><button className="new-chat" onClick={resetChat}><Plus size={15}/> New chat</button><button className="icon-btn" aria-label="Close chat" onClick={() => setShowChat(false)}><X size={20}/></button></div>
          </div>
          <div className="chat-notice"><ShieldCheck size={15}/> {mode === 'demo' ? 'Demo mode: simple pre-written answers, AI is not connected. Chats are not saved.' : "Your chat isn't saved. Avoid sharing identifying details."}</div>
          <div className="chat-messages" role="log" aria-live="polite">
            {messages.map((m, i) => <div className={`message ${m.role}`} key={i}>
              {m.role === 'assistant' && <span className="message-avatar"><Flower2 size={16}/></span>}
              <div className={m.mode === 'safety' ? 'bubble urgent' : 'bubble'}>{m.content}</div>
            </div>)}
            {loading && <div className="message assistant"><span className="message-avatar"><Flower2 size={16}/></span><div className="bubble typing"><i/><i/><i/></div></div>}
            {error && <div className="chat-error">{error}</div>}
            <div ref={endRef}/>
          </div>
          {messages.length === 1 && <div className="quick-prompts"><span>YOU CAN START WITH</span><div>{topics.slice(0,3).map(t => <button key={t.id} onClick={() => startTopic(t)}>{t.title} <ArrowUpRight size={13}/></button>)}</div></div>}
          <form className="chat-input-wrap" onSubmit={sendMessage}>
            <input ref={inputRef} value={input} onChange={e => setInput(e.target.value)} placeholder="Type what's on your mind..." maxLength={3000} aria-label="Your message"/>
            <button className="send-btn" disabled={!input.trim() || loading} aria-label="Send message"><Send size={17}/></button>
          </form>
          <div className="chat-disclaimer">AuraCare shares general education, not medical advice. For urgent symptoms, contact local emergency services.</div>
        </div>
      </div>}
    </div>
  )
}

export default App
