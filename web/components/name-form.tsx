import { useState } from 'react';
import { useTexts } from '../lib/language-context';

interface NameFormProps {
  userId: string;
  onSave: (name: string) => void;
}

export function NameForm({ userId, onSave }: NameFormProps) {
  const t = useTexts();
  const [name, setName] = useState(userId);
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onSave(name.trim());
      }}
    >
      <label>
        {t.name}{' '}
        <input
          value={name}
          maxLength={50}
          required
          dir="auto"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <button disabled={name.trim() === '' || name.trim() === userId}>
        {userId ? t.changeName : t.save}
      </button>
    </form>
  );
}
