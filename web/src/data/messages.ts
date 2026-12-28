import { create } from 'zustand';
import { problemOf } from './useLoad';

/** A short message at the bottom of the screen. */
export const useMessage = create<{ message: string }>()(() => ({ message: '' }));
let timer: ReturnType<typeof setTimeout> | undefined;

export function say(message: string) {
  useMessage.setState({ message });
  clearTimeout(timer);
  timer = setTimeout(() => {
    useMessage.setState({ message: '' });
  }, 8000);
}

/** Does something, and says that it worked, or why it didn't. */
export async function attempt(work: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await work();
    if (done) say(done);
    return true;
  } catch (error) {
    const { title, message } = problemOf(error);
    say(`${title}. ${message}`);
    return false;
  }
}
