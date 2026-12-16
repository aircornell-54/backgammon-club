import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink, signOut } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, doc, collection, setDoc, getDoc, updateDoc, addDoc, deleteDoc, onSnapshot, query, where, orderBy, limit } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const configured = !String(firebaseConfig.apiKey).includes('PASTE');
const app = configured ? initializeApp(firebaseConfig) : null;
const auth = app && getAuth(app);
const fdb = app && getFirestore(app);
const wrap = s => ({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: s.metadata });
const here = () => location.origin + location.pathname;

export const api = {
  configured,
  onAuth(cb) {
    if (!auth) return cb(null);
    onAuthStateChanged(auth, u => cb(u && u.email ? { uid: u.uid, email: u.email.toLowerCase(), name: u.displayName || '' } : null));
  },
  google: () => signInWithPopup(auth, new GoogleAuthProvider()),
  async sendLink(email) {
    await sendSignInLinkToEmail(auth, email, { url: here(), handleCodeInApp: true });
    try { localStorage.setItem('bgEmail', email); } catch (e) {}
  },
  isLink: () => !!auth && isSignInWithEmailLink(auth, location.href),
  async finishLink(email) {
    await signInWithEmailLink(auth, email, location.href);
    try { localStorage.removeItem('bgEmail'); } catch (e) {}
    history.replaceState(null, '', here() + location.hash);
  },
  savedEmail() { try { return localStorage.getItem('bgEmail') || ''; } catch (e) { return ''; } },
  signOut: () => signOut(auth),
  async isAdmin(email) { try { return (await getDoc(doc(fdb, 'admins', email))).exists(); } catch (e) { return false; } },
  watchRooms(email, cb, err) { return onSnapshot(query(collection(fdb, 'rooms'), where('members', 'array-contains', email)), s => cb(wrap(s)), err); },
  watch(path, cb, err, opt) {
    let q = collection(fdb, path);
    if (opt && opt.order) q = query(q, orderBy(opt.order, 'desc'), limit(opt.limit || 200));
    return onSnapshot(q, s => cb(wrap(s)), err);
  },
  set: (path, data) => setDoc(doc(fdb, path), data),
  update: (path, data) => updateDoc(doc(fdb, path), data),
  add: (path, data) => addDoc(collection(fdb, path), data),
  del: path => deleteDoc(doc(fdb, path)),
  newId: path => doc(collection(fdb, path)).id
};
