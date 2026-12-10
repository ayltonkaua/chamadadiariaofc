import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useEscolaConfig } from '@/contexts/EscolaConfigContext';
import {
  Home,
  CalendarCheck,
  FileText,
  Menu,
  ScanLine, // Ícone do Scanner
  Ticket,   // Ícone do Ingresso
  Wallet
} from 'lucide-react';
import { cn } from '@/lib/utils';

export function MobileNav() {
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const location = useLocation();
  const [isStaff, setIsStaff] = useState(false);

  // Verifica se o usuário (aluno ou prof) é Staff de evento
  useEffect(() => {
    const checkMonitor = async () => {
      if (!user) return;

      let query = supabase.from('eventos_staff').select('id', { count: 'exact', head: true });

      if (user.aluno_id) {
        query = query.eq('aluno_id', user.aluno_id);
      } else {
        query = query.eq('user_id', user.id);
      }

      const { count } = await query;
      if (count && count > 0) setIsStaff(true);
    };
    checkMonitor();
  }, [user]);

  // Se não for aluno nem staff, e estiver em desktop, não mostra nada (o Sidebar cuida)
  // Mas no mobile, sempre mostra para navegação rápida

  const isActive = (path: string) => location.pathname === path;
  const activeColor = config?.cor_primaria || '#004687';

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 flex h-16 items-center justify-around border-t border-outline-variant/70 bg-surface-container-lowest px-4 py-2 md:hidden">

      {/* 1. Home / Dashboard */}
      <Link to={user?.type === 'aluno' ? '/portal-aluno' : '/dashboard'} className="flex w-16 flex-col items-center justify-center">
        <Home
          size={24}
          color={isActive(user?.type === 'aluno' ? '/portal-aluno' : '/dashboard') ? activeColor : '#727782'}
          strokeWidth={isActive(user?.type === 'aluno' ? '/portal-aluno' : '/dashboard') ? 2.5 : 2}
        />
        <span className={cn("mt-1 font-label text-label-sm", isActive('/dashboard') ? "text-primary" : "text-outline")}>
          Início
        </span>
      </Link>

      {/* 2. Ingresso (Só para Alunos) */}
      {user?.type === 'aluno' && (
        <Link to="/aluno/ingresso" className="flex w-16 flex-col items-center justify-center">
          <Ticket
            size={24}
            color={isActive('/aluno/ingresso') ? activeColor : '#727782'}
          />
          <span className={cn("mt-1 font-label text-label-sm", isActive('/aluno/ingresso') ? "text-primary" : "text-outline")}>
            Ingresso
          </span>
        </Link>
      )}

      {/* 3. Benefícios (Só para Alunos) */}
      {user?.type === 'aluno' && (
        <Link to="/aluno/beneficios" className="flex w-16 flex-col items-center justify-center">
          <Wallet
            size={24}
            color={isActive('/aluno/beneficios') ? activeColor : '#727782'}
          />
          <span className={cn("mt-1 font-label text-label-sm", isActive('/aluno/beneficios') ? "text-primary" : "text-outline")}>
            Benefícios
          </span>
        </Link>
      )}

      {/* 3. Scanner (Só para Staff/Monitores) */}
      {isStaff && (
        <Link to="/evento/scanner" className="-mt-6 flex w-16 flex-col items-center justify-center">
          <div className="rounded-full border-4 border-surface-container-lowest bg-primary p-3">
            <ScanLine size={24} color="white" />
          </div>
          <span className="mt-1 font-label text-label-sm font-bold text-primary">
            Scanner
          </span>
        </Link>
      )}

      {/* 4. Perfil / Outros (Exemplo) */}
      {/* Você pode adicionar mais itens aqui se precisar */}

    </nav>
  );
}