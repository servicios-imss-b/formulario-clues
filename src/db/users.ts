import { db } from './index.ts';
import { usuarios } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, nombre?: string) {
  try {
    const result = await db
      .insert(usuarios)
      .values({
        uid,
        email,
        nombre: nombre ?? null,
      })
      .onConflictDoUpdate({
        target: usuarios.uid,
        set: {
          email,
          ...(nombre ? { nombre } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
