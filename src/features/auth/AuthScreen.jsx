/**
 * @fileoverview Pantalla de Autenticación estilo shadcn `login-04` (tarjeta centrada 2 columnas).
 *
 * Columna Izquierda: Formulario limpio de Inicio de Sesión y Registro institucional `@soyneto.com`.
 * Columna Derecha (`md+`): Hero visual corporativo de Soporte Técnico Tiendas Neto en CIA Sureste.
 */

import { useState, useEffect } from 'react';
import {
  LockKey,
  EnvelopeSimple,
  User,
  WarningCircle,
  ArrowRight,
  Eye,
  EyeSlash,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { supabase, esCorreoSoyNeto } from '@/lib/supabase';

export function AuthScreen({ onAuthSuccess, toast }) {
  const [modo, setModo] = useState('login'); // 'login' | 'registro'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nombre, setNombre] = useState('');
  const [permitirRegistros, setPermitirRegistros] = useState(true);

  // Consultar en tiempo real si el Administrador permite nuevos registros
  useEffect(() => {
    supabase
      .from('configuracion')
      .select('valor')
      .eq('clave', 'permitir_registros')
      .maybeSingle()
      .then(({ data }) => {
        if (data && typeof data.valor === 'boolean') {
          setPermitirRegistros(data.valor);
        }
      })
      .catch(() => {});
  }, []);

  const emailValido = esCorreoSoyNeto(email);

  // Manejador de Login
  const handleLogin = async (e) => {
    e?.preventDefault();
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMsg('Ingresa tu correo institucional');
      return;
    }
    if (!esCorreoSoyNeto(cleanEmail)) {
      setErrorMsg('Debes ingresar con un correo oficial @soyneto.com');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres');
      return;
    }

    setCargando(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) throw error;

      // Vincular auth_id si no estaba vinculado
      if (data?.user) {
        try {
          await supabase
            .from('ingenieros')
            .update({
              auth_id: data.user.id,
              email: cleanEmail,
              updated_at: new Date().toISOString(),
            })
            .ilike('email', cleanEmail);
        } catch {}
      }

      toast?.(`Bienvenido, ${data.user.email}`);
      onAuthSuccess?.(data.user);
    } catch (err) {
      console.error('[Login Error]:', err);
      let msg = err.message || 'Error de autenticación';
      if (msg.includes('Invalid login credentials')) {
        msg = 'Correo o contraseña incorrectos. Si aún no tienes cuenta, ve a la pestaña "Registrarte".';
      }
      setErrorMsg(msg);
    } finally {
      setCargando(false);
    }
  };

  // Manejador de Registro con Nombre Manual (Apto para Ingenieros, Coordinador y Nuevo Personal)
  const handleRegistro = async (e) => {
    e?.preventDefault();
    setErrorMsg('');

    if (!permitirRegistros) {
      setErrorMsg('El registro de nuevos usuarios está deshabilitado por el Administrador.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanNombre = nombre.trim().toUpperCase();

    if (!cleanNombre || cleanNombre.length < 3) {
      setErrorMsg('Escribe tu nombre completo');
      return;
    }
    if (!cleanEmail) {
      setErrorMsg('Ingresa tu correo institucional');
      return;
    }
    if (!esCorreoSoyNeto(cleanEmail)) {
      setErrorMsg('El registro requiere un correo @soyneto.com');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres');
      return;
    }

    setCargando(true);
    try {
      // 1. Crear usuario en Supabase Auth
      const esAdmin = cleanEmail.includes('herwing');
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            nombre: cleanNombre,
            rol: esAdmin ? 'admin' : 'ingeniero',
          },
        },
      });

      if (error) throw error;

      // 2. Asociar o registrar en la tabla de ingenieros
      const { data: existente } = await supabase
        .from('ingenieros')
        .select('*')
        .ilike('nombre', cleanNombre)
        .maybeSingle();

      const puestoEstimado =
        cleanNombre.includes('COORDINADOR') || cleanNombre.includes('CORDINADOR')
          ? 'COORDINADOR DE SOPORTE TECNICO'
          : 'INGENIERO DE SOPORTE TECNICO';

      if (existente) {
        await supabase
          .from('ingenieros')
          .update({
            auth_id: data.user?.id || null,
            email: cleanEmail,
            rol: esAdmin ? 'admin' : existente.rol || 'ingeniero',
            updated_at: new Date().toISOString(),
          })
          .eq('nombre', existente.nombre);
      } else {
        await supabase.from('ingenieros').insert({
          nombre: cleanNombre,
          puesto: puestoEstimado,
          email: cleanEmail,
          auth_id: data.user?.id || null,
          rol: esAdmin ? 'admin' : 'ingeniero',
          updated_at: new Date().toISOString(),
        });
      }

      toast?.(`Cuenta creada para ${cleanNombre}. ¡Bienvenido!`);
      if (data?.user) {
        onAuthSuccess?.(data.user);
      } else {
        setModo('login');
        setErrorMsg('Cuenta registrada correctamente. Ya puedes iniciar sesión.');
      }
    } catch (err) {
      console.error('[Registro Error]:', err);
      let msg = err.message || 'Error al crear la cuenta';
      if (msg.includes('User already registered')) {
        msg = 'Ya existe una cuenta con este correo. Inicia sesión en la pestaña correspondiente.';
      }
      setErrorMsg(msg);
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-muted/50 dark:bg-background p-4 sm:p-6 md:p-10 text-foreground">
      <div className="w-full max-w-sm md:max-w-3xl flex flex-col gap-5">
        <Card className="overflow-hidden p-0 border-border/80 shadow-xl bg-card">
          <div className="grid p-0 md:grid-cols-2">
            {/* ================= COLUMNA IZQUIERDA: FORMULARIO (login-04) ================= */}
            <div className="p-6 sm:p-8 flex flex-col justify-center">
              <div className="flex flex-col gap-5">
                {/* Marca + Encabezado centrado estilo login-04 */}
                <div className="flex flex-col items-center text-center gap-2">
                  <div className="flex items-center gap-2">
                    <img
                      src="/logo-app.png"
                      alt="Tiendas Neto"
                      className="h-9 w-9 rounded-xl object-contain bg-white p-0.5 border border-border/60 shadow-2xs"
                    />
                    <span className="text-sm font-bold tracking-tight text-foreground">
                      Neto Ops · Sureste
                    </span>
                  </div>
                  <div className="space-y-1 mt-1">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">
                      {modo === 'login' ? 'Bienvenido de vuelta' : 'Crear cuenta'}
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground text-balance">
                      {modo === 'login'
                        ? 'Inicia sesión con tu correo institucional @soyneto.com'
                        : 'Registra tu cuenta de Soporte Técnico CIA Sureste'}
                    </p>
                  </div>
                </div>

                {/* Alerta de error */}
                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2 animate-in fade-in duration-200"
                  >
                    <WarningCircle weight="fill" className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="flex-1">{errorMsg}</span>
                  </div>
                )}

                {/* ================= FORMULARIO LOGIN ================= */}
                {modo === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="login-email" className="text-xs font-medium">
                        Correo institucional
                      </Label>
                      <div className="relative">
                        <EnvelopeSimple
                          weight="duotone"
                          className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="nombre.apellido@soyneto.com"
                          className="pl-9 h-10 text-base sm:text-sm"
                          required
                          autoFocus
                        />
                      </div>
                      {email && !emailValido && (
                        <p className="text-[11px] text-amber-500 flex items-center gap-1">
                          <WarningCircle weight="bold" aria-hidden="true" />
                          Debe pertenecer al dominio @soyneto.com
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="login-password" className="text-xs font-medium">
                          Contraseña
                        </Label>
                      </div>
                      <div className="relative">
                        <LockKey
                          weight="duotone"
                          className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="pl-9 pr-10 h-10 text-base sm:text-sm"
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? (
                            <EyeSlash className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                    </div>

                    <Button
                      type="submit"
                      disabled={cargando || !emailValido}
                      className="w-full h-10 text-sm font-semibold rounded-lg"
                    >
                      {cargando ? 'Iniciando sesión…' : 'Iniciar sesión'}
                      <ArrowRight weight="bold" className="ml-1.5 h-4 w-4" aria-hidden="true" />
                    </Button>
                  </form>
                )}

                {/* ================= FORMULARIO REGISTRO ================= */}
                {modo === 'registro' && (
                  <form onSubmit={handleRegistro} className="space-y-3.5">
                    {!permitirRegistros ? (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                        <WarningCircle weight="fill" className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" aria-hidden="true" />
                        <div>
                          <span className="font-semibold block text-sm">Registros deshabilitados</span>
                          <p className="text-muted-foreground mt-0.5 leading-normal">
                            El registro de nuevos usuarios está cerrado temporalmente por el Administrador. Si necesitas una cuenta, contacta a Herwing Eduardo Vázquez Macías.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <Label htmlFor="reg-nombre" className="text-xs font-medium">
                            Nombre completo
                          </Label>
                          <div className="relative">
                            <User
                              weight="duotone"
                              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <Input
                              id="reg-nombre"
                              autoComplete="name"
                              value={nombre}
                              onChange={(e) => setNombre(e.target.value.toUpperCase())}
                              placeholder="NOMBRE Y APELLIDOS"
                              className="pl-9 h-10 text-base sm:text-xs font-semibold uppercase"
                              required
                              autoFocus
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="reg-email" className="text-xs font-medium">
                            Correo institucional
                          </Label>
                          <div className="relative">
                            <EnvelopeSimple
                              weight="duotone"
                              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <Input
                              id="reg-email"
                              type="email"
                              autoComplete="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="nombre.apellido@soyneto.com"
                              className="pl-9 h-10 text-base sm:text-sm"
                              required
                            />
                          </div>
                          {email && !emailValido && (
                            <p className="text-[11px] text-amber-500 flex items-center gap-1">
                              <WarningCircle weight="bold" aria-hidden="true" />
                              Debe ser @soyneto.com
                            </p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="reg-password" className="text-xs font-medium">
                            Contraseña
                          </Label>
                          <div className="relative">
                            <LockKey
                              weight="duotone"
                              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <Input
                              id="reg-password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Mínimo 6 caracteres"
                              className="pl-9 pr-10 h-10 text-base sm:text-sm"
                              required
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                              onClick={() => setShowPassword((v) => !v)}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
                            >
                              {showPassword ? (
                                <EyeSlash className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </Button>
                          </div>
                        </div>

                        <Button
                          type="submit"
                          disabled={cargando || !emailValido || !permitirRegistros}
                          className="w-full h-10 text-sm font-semibold rounded-lg mt-1"
                        >
                          {cargando ? 'Creando cuenta…' : 'Crear cuenta'}
                          <ArrowRight weight="bold" className="ml-1.5 h-4 w-4" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </form>
                )}

                {/* Separador + Cambio de modo estilo login-04 */}
                <div className="relative flex items-center justify-center">
                  <Separator />
                  <span className="absolute bg-card px-2 text-[11px] text-muted-foreground">
                    Acceso interno
                  </span>
                </div>

                <div className="text-center text-xs text-muted-foreground">
                  {modo === 'login' ? (
                    <>
                      ¿Aún no tienes cuenta?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setModo('registro');
                          setErrorMsg('');
                        }}
                        className="font-semibold text-foreground underline underline-offset-4 hover:text-primary transition-colors cursor-pointer"
                      >
                        Regístrate
                      </button>
                    </>
                  ) : (
                    <>
                      ¿Ya tienes cuenta?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setModo('login');
                          setErrorMsg('');
                        }}
                        className="font-semibold text-foreground underline underline-offset-4 hover:text-primary transition-colors cursor-pointer"
                      >
                        Inicia sesión
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* ================= COLUMNA DERECHA: IMAGEN CORPORATIVA (login-04) ================= */}
            <div className="relative hidden md:block bg-muted overflow-hidden min-h-[460px]">
              <img
                src="/hero-ingeniero.png"
                alt="Soporte Técnico Tiendas Neto"
                className="absolute inset-0 h-full w-full object-cover object-center dark:brightness-[0.82]"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <div className="absolute inset-0 bg-linear-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 rounded-xl bg-slate-950/70 backdrop-blur-md border border-white/10 p-4 text-white">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                  <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-semibold">
                    CIA Sureste
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Planeación de rutas, agenda semanal y conciliación de combustible para Soporte Técnico.
                </p>
              </div>
            </div>
          </div>
        </Card>

        <p className="px-4 text-center text-[11px] text-muted-foreground text-balance">
          Tiendas Neto · Plataforma operativa interna de Soporte Técnico CIA Sureste.
        </p>
      </div>
    </div>
  );
}
