'use client';

import { useSyncExternalStore } from 'react';

// Suscripción vacía: el valor solo cambia de servidor (false) a cliente (true).
const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Indica si el componente ya se hidrató en el navegador.
 *
 * Sirve para deshabilitar formularios con datos sensibles durante el primer
 * render: antes de hidratar no hay manejador de React y un Enter dispararía un
 * envío nativo con los campos en la URL. Usa `useSyncExternalStore` en lugar de
 * un `useEffect` + `setState` para no provocar un render en cascada.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}
