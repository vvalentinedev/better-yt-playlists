import { nanoid } from 'nanoid';
import type { FolderId } from './model';

export const newFolderId = (): FolderId => 'f_' + nanoid(10);
