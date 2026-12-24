import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronDown } from 'lucide-react'
import { PageHeader } from '../components/ui'
import { CONTACT } from '../lib/constants'

/**
 * Privacy Policy, Terms of Use and Help. Plain words, and only what the app really does.
 * When something new leaves the phone (another service, more data to the AI), change the Privacy page and UPDATED.
 * The download page has copies of Privacy and Terms: after a change, run npm run site:pages.
 */
const UPDATED = 'December 22, 2026'
const GEMINI_TERMS = 'https://ai.google.dev/gemini-api/terms'

const Out = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={to} target="_blank" rel="noreferrer" className={linkLook}>{children}</a>
)
const In = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to} className={linkLook}>{children}</Link>
const linkLook = 'font-semibold text-orange-700 underline dark:text-orange-400'

const Points = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5 marker:text-orange-500">{children}</ul>
const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-orange-600">{children}</ol>

/** The page in a few lines, for people who read only the top */
function Short({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-500/30 dark:bg-orange-500/10">
      <h2 className="font-bold">In short</h2>
      <div className="mt-2 text-[15px] leading-relaxed"><Points>{children}</Points></div>
    </section>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="font-bold">{title}</h2>
      <div className="mt-2 space-y-2.5 text-[15px] leading-relaxed text-stone-700 dark:text-stone-300">{children}</div>
    </section>
  )
}

/** A help topic: tap to open */
function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group card p-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 font-bold [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown className="h-5 w-5 shrink-0 text-stone-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-2.5 px-4 pb-4 text-[15px] leading-relaxed text-stone-700 dark:text-stone-300">{children}</div>
    </details>
  )
}

/** Shown once a name or an email is filled in (lib/constants.ts) */
function ContactPart() {
  if (!CONTACT.name && !CONTACT.email) return null
  return (
    <Part title="Contact">
      <p>
        {CONTACT.name && <>AnoYun is made by {CONTACT.name}. </>}
        {CONTACT.email && <>For questions, email <a href={`mailto:${CONTACT.email}`} className={linkLook}>{CONTACT.email}</a>.</>}
      </p>
    </Part>
  )
}

function Privacy() {
  return (
    <>
      <Short>
        <li>Your notes are saved on this device. There is no AnoYun account, and no AnoYun server that keeps them.</li>
        <li>No ads and no tracking. We never see or sell what you save.</li>
        <li>The AI is optional. If you add a Gemini key, what you save is sent to Google so the AI can read it.</li>
      </Short>

      <Part title="What is saved on this device">
        <p>Your notes, recordings, photos, people, tasks, events, debts, places, checks, parking spots, facts, Ask chats, recent searches and settings, including your Gemini key.</p>
        <p>We can’t see any of it. But someone who can open this app on your device can, so keep your screen locked. Facts you mark as sensitive are encrypted and need your PIN. Everything else is not.</p>
      </Part>

      <Part title="What goes to Google when you use the AI">
        <p>Only after you add a Gemini key in <In to="/settings">Settings</In>, and only while you’re online:</p>
        <Points>
          <li><b>Voice notes</b>, to turn them into text.</li>
          <li><b>Photos</b> in your notes, to read the words in them.</li>
          <li><b>The words of your notes</b>, with the names of people you saved and your check buttons, to sort out tasks, events and tags.</li>
          <li><b>The text of what you saved</b>, so Ask can find it later: notes, people’s details, tasks, events, debts, where you put things, and facts not marked as sensitive.</li>
          <li><b>Your questions in Ask</b>, with the records that may answer them, your recent checks and your parking notes.</li>
        </Points>
        <p>It goes straight from your device to Google with your own key. It doesn’t pass through us.</p>
        <p><b>Never sent to the AI:</b> facts marked as sensitive, your PIN, and the map location of your parking spot. If you type any of these into a normal note, they are sent like the rest of that note.</p>
        <p>You can turn off parts of this in Settings. To stop all of it, remove your key.</p>
      </Part>

      <Part title="What Google does with it">
        <Points>
          <li><b>Free Gemini plan:</b> Google may use what you send, and the answers, to improve its products. Human reviewers may read some of it, after it is separated from your account and key. Google asks you not to send sensitive, confidential or personal information on this plan.</li>
          <li><b>Paid Gemini plan</b> (billing turned on for your key): Google says it doesn’t use it to improve its products. It keeps it for a limited time to check for misuse.</li>
        </Points>
        <p>In Europe, the United Kingdom and Switzerland, Google applies the paid plan’s data rules to the free one too. Google can change its rules, so read <Out to={GEMINI_TERMS}>Google’s Gemini API terms</Out>.</p>
      </Part>

      <Part title="Other services">
        <Points>
          <li><b>Live dictation</b> uses your phone’s speech service, which may send your voice to its maker, such as Google. “Record voice” does not.</li>
          <li><b>Read aloud</b> uses your device’s voices. Some of them may need the internet.</li>
          <li><b>The Parking map</b> sends the saved spot to OpenStreetMap when the map shows. Google Maps gets it only when you tap its button or link.</li>
        </Points>
      </Part>

      <Part title="Permissions">
        <p>AnoYun asks only when you use something that needs it: the microphone to record or dictate, the camera to take a photo, your location for Parking, and notifications and alarms for reminders. You can say no and still use the rest.</p>
      </Part>

      <Part title="Backups">
        <p>A backup is a file in your phone’s Documents folder. You make it in Settings, and the app makes one by itself once a week. It never leaves your phone unless you send it somewhere. It holds everything you saved, except your Gemini key. Only sensitive facts are encrypted in it, so anyone who gets the file can read the rest. Keep it somewhere safe.</p>
      </Part>

      <Part title="Deleting your data">
        <p>You can delete any note, or everything at once with “Delete all data on this device” in <In to="/settings">Settings</In>. We have no copy, so we can’t bring it back.</p>
        <p>This doesn’t remove backup files in your Documents folder or copies you sent elsewhere, or what Google already received.</p>
      </Part>

      <Part title="Other people in your notes">
        <p>You may save things about other people, like birthdays, debts or a recording. Please be careful with them, and ask before you record someone.</p>
      </Part>

      <Part title="Age and changes">
        <p>Google requires you to be 18 or older to use the AI features. If this page changes, the new version comes with an app update and a new date at the top.</p>
      </Part>
    </>
  )
}

function Terms() {
  return (
    <>
      <Short>
        <li>AnoYun helps you remember, but it can miss things or be wrong. Check what matters.</li>
        <li>You own what you save, and you are the only one who can back it up.</li>
        <li>By using the app, you agree to this page.</li>
      </Short>

      <Part title="The AI can be wrong">
        <p>It can mishear a recording, pick the wrong date, or give a wrong answer. Check important things against your own note.</p>
        <p>Don’t rely on it for medical, legal or money decisions. “Did I do it” only knows what you tapped, so don’t use it as your only way to track medicine.</p>
      </Part>

      <Part title="Reminders can be missed">
        <p>Your phone shows the reminders, and it can hold them back or drop them: notifications turned off, Do Not Disturb, battery saving, or the app force stopped. The AI can also pick the wrong time. Don’t use AnoYun alone for anything you can’t afford to miss.</p>
      </Part>

      <Part title="Your data and your backup">
        <p>What you save is yours. It is kept only on your device, so it can be lost if you lose the device, clear the app’s data or remove the app. We can’t recover it. Make backups, and keep a copy outside your phone.</p>
        <p>Your PIN can’t be recovered either. If you forget it, your sensitive facts can’t be opened again.</p>
      </Part>

      <Part title="Your Gemini key">
        <Points>
          <li>The key is yours. Keep it private. Any cost from Google is between you and Google.</li>
          <li>When you use the AI, <Out to={GEMINI_TERMS}>Google’s terms</Out> apply too. You must be 18 or older.</li>
          <li>In Europe, the United Kingdom and Switzerland, use a key with Google’s paid plan.</li>
        </Points>
      </Part>

      <Part title="Use it fairly">
        <p>Don’t use AnoYun to break the law, to harm someone, or to record people in secret.</p>
      </Part>

      <Part title="No guarantee">
        <p>AnoYun is provided as it is. We try to keep it working well, but we can’t promise it will always work or never lose data. As far as the law allows, we are not responsible for losses from using it. This doesn’t take away any right the law gives you.</p>
      </Part>

      <Part title="Changes">
        <p>The app and this page can change. The date at the top shows the latest version. If you don’t agree with a change, you can export your data and stop using the app.</p>
      </Part>
    </>
  )
}

function Help() {
  return (
    <>
      <Topic title="Save a note">
        <p>On <In to="/">Home</In>, tap the big microphone and talk, or switch to Type. You can add photos too. It works offline.</p>
        <p>With a Gemini key, the AI turns your voice into text and finds the tasks, events and people in it.</p>
      </Topic>
      <Topic title="Add a task or an event yourself">
        <p>Open <In to="/tasks">Tasks</In> or <In to="/events">Events</In> and tap the Add button. Pick a day so it shows in your check-in.</p>
      </Topic>
      <Topic title="Open something faster">
        <p>Long-press the AnoYun icon on your phone for shortcuts: Voice note (starts recording right away), Quick note, Where, Ask and Checks. Open the app once first.</p>
        <p>There is also a widget for your home screen: hold an empty spot, tap Widgets, then AnoYun. Voice records and Type opens a small box to write in, both without opening the app. AnoYun adds them to your notes, and sorts them, the next time you open it.</p>
      </Topic>

      <Topic title="Get reminders">
        <p>Anything with a date reminds you by itself, without internet and with the app closed. Things with a time come at that time (events 1 hour before), and things with only a day come together at 8:00 AM. Change this in <In to="/settings">Settings</In>.</p>
        <p>Tap Remind me on a task or event to see when it will come. For a whole note, open it and tap ⋯, then Remind me.</p>
        <p>A voice note saved offline has no reminder until the AI reads it. Tap Add a time under it to set one yourself.</p>
        <p><b>Nothing came?</b> In Settings, check that reminders and alarms are allowed. If you force stop the app, open it once so the reminders are set again.</p>
      </Topic>
      <Topic title="Use the daily check-in">
        <p>Tap the cards icon at the top. Swipe right if you did it, left to skip, or tap Tomorrow to move it.</p>
        <p>Made a mistake? Tap Undo, or open the check-in again and tap Change.</p>
      </Topic>
      <Topic title="Find something again">
        <p>Use <In to="/search">Search</In> for a word, or <In to="/ask">Ask</In> a question like “Saan ko nilagay ang susi?”. For older things, add a date, like “noong Dec 1”.</p>
        <p>Ask answers from your notes and needs the internet and a Gemini key. Search works offline.</p>
      </Topic>
      <Topic title="Get a Gemini key for the AI">
        <Steps>
          <li>Open <Out to="https://aistudio.google.com/apikey">Google AI Studio</Out> and sign in with your Google account.</li>
          <li>Tap Create API key, then copy it.</li>
          <li>Paste it in <In to="/settings">Settings</In> under Gemini AI, and tap Test key.</li>
        </Steps>
        <p>Before you add it, read what is sent to Google in the <In to="/privacy">Privacy Policy</In>.</p>
      </Topic>
      <Topic title="Make a backup or move to a new phone">
        <Steps>
          <li>On the old phone, open <In to="/settings">Settings</In>, then Backup, and tap Back up now.</li>
          <li>Tap Send a copy, and send the file to your new phone or Google Drive.</li>
          <li>On the new phone, open Settings, then Backup, and tap Restore. This replaces what is already there.</li>
          <li>Add your Gemini key again. It is never in the backup.</li>
        </Steps>
      </Topic>
      <Topic title="Lock IDs and passwords">
        <p>Save them in <In to="/facts">Facts</In> and mark them as sensitive. They are encrypted with your PIN and never sent to the AI.</p>
        <p>There is no way to recover a forgotten PIN, so pick one you will remember.</p>
      </Topic>
      <Topic title="Update the app">
        <p>Install the new version’s APK file over the app you have. Your notes stay. Don’t uninstall the old one first: that deletes them.</p>
        <p>Make a backup in <In to="/settings">Settings</In> before a big update, just in case.</p>
      </Topic>
      <Topic title="The AI is not working">
        <Points>
          <li>Check your internet, then tap Test key in <In to="/settings">Settings</In>.</li>
          <li>If it says you reached the free limit, wait a minute. Your notes are safe and will be read later.</li>
          <li>If a note was read wrong, open it and tap Re-analyze, or edit the task yourself.</li>
        </Points>
      </Topic>
    </>
  )
}

const PAGES = {
  privacy: { title: 'Privacy Policy', body: Privacy },
  terms: { title: 'Terms of Use', body: Terms },
  help: { title: 'Help', body: Help },
}

export default function Info({ page }: { page: keyof typeof PAGES }) {
  const { title, body: Body } = PAGES[page]
  return (
    <div>
      <PageHeader title={title} subtitle={page === 'help' ? 'How to use AnoYun' : `Updated ${UPDATED}`} />
      <div className="space-y-3">
        <Body />
        <ContactPart />
      </div>
    </div>
  )
}
