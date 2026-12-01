/**
 * Pantalla mínima mientras se comprueba la cookie de sesión. Evita mostrar el
 * formulario de acceso durante un instante a quien ya tiene sesión (por ejemplo
 * al abrir el acceso directo de la PWA).
 */
export default function AuthBoot() {
  return (
    <div className="wy auth-boot" role="status" aria-live="polite">
      <span className="auth-boot-spinner" aria-hidden />
      <span className="auth-boot-label">Cargando tu sesión…</span>
    </div>
  );
}
