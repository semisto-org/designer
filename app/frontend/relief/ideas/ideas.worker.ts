// Counts one idea away from the page, which stays under the hand. Stopped by
// ending it (useFigures.ts): what was being counted is no longer true.
import { count, type Ask } from './figures.ts'

self.onmessage = ({ data }: MessageEvent<Ask>) => { void count(data, (told) => self.postMessage(told)) }
