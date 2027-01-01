'use client';

import { useEffect } from 'react';
import { BookingPanel } from '../components/booking-panel';
import { EventHeader } from '../components/event-header';
import { NameForm } from '../components/name-form';
import { TextsContext } from '../lib/language-context';
import { texts, type Language } from '../lib/texts';
import { useStoredValue } from '../lib/use-stored-value';

export default function Page() {
  const [storedLanguage, setLanguage] = useStoredValue('language');
  const [userId, setUserId] = useStoredValue('userId');
  const language: Language = storedLanguage === 'ar' ? 'ar' : 'en';
  const t = texts[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  if (userId === undefined) return null; // local storage is not read yet

  return (
    <TextsContext value={t}>
      <main className="mx-auto max-w-[1100px] p-4">
        <button
          className="float-end"
          lang={language === 'ar' ? 'en' : 'ar'}
          onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
        >
          {t.otherLanguage}
        </button>
        <EventHeader />
        <NameForm key={userId} userId={userId ?? ''} onSave={setUserId} />
        {userId ? <BookingPanel key={`booking-${userId}`} userId={userId} /> : <p>{t.enterName}</p>}
      </main>
    </TextsContext>
  );
}
