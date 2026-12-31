import { createContext, useContext } from 'react';
import { texts, type Texts } from './texts';

export const TextsContext = createContext<Texts>(texts.en);
export const useTexts = () => useContext(TextsContext);
