import { useEscolaConfig } from '@/contexts/EscolaConfigContext';

const DEFAULT_PRIMARY_HEX = '#004687';
const DEFAULT_SECONDARY_HEX = '#F3F3FA';

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const normalized = hex.trim().replace('#', '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((c) => c + c)
          .join('')
      : normalized;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;

  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export const useEscolaTheme = () => {
  const { config } = useEscolaConfig();

  const primaryColor = config?.cor_primaria || DEFAULT_PRIMARY_HEX;
  const secondaryColor = config?.cor_secundaria || DEFAULT_SECONDARY_HEX;

  const getThemeStyles = {
    // Estilos para botões primários
    primaryButton: {
      backgroundColor: primaryColor,
      color: '#ffffff',
      '&:hover': {
        backgroundColor: `${primaryColor}dd`, // 87% de opacidade
      },
      '&:active': {
        backgroundColor: `${primaryColor}bb`, // 73% de opacidade
      }
    },

    // Estilos para botões secundários
    secondaryButton: {
      backgroundColor: 'transparent',
      color: primaryColor,
      border: `1px solid ${primaryColor}`,
      '&:hover': {
        backgroundColor: `${primaryColor}10`, // 10% de opacidade
      }
    },

    // Estilos para links ativos
    activeLink: {
      backgroundColor: `${primaryColor}20`, // 20% de opacidade
      color: primaryColor,
    },

    // Estilos para links inativos
    inactiveLink: {
      color: primaryColor,
      '&:hover': {
        backgroundColor: `${primaryColor}10`, // 10% de opacidade
      }
    },

    // Estilos para cards com tema
    themedCard: {
      borderColor: `${primaryColor}30`, // 30% de opacidade
      backgroundColor: secondaryColor,
    },

    // Estilos para textos com cor primária
    primaryText: {
      color: primaryColor,
    },

    // Estilos para backgrounds com cor secundária
    secondaryBackground: {
      backgroundColor: secondaryColor,
    },

    // Estilos para bordas com cor primária
    primaryBorder: {
      borderColor: primaryColor,
    },

    // Estilos para badges/indicadores
    badge: {
      backgroundColor: `${primaryColor}20`,
      color: primaryColor,
    }
  };

  const getCSSVariables = () => {
    const hsl = hexToHsl(primaryColor) ?? { h: 209, s: 100, l: 26 };
    const containerL = Math.min(hsl.l + 12, 46);
    const containerS = Math.min(hsl.s, 82);
    const softS = Math.min(hsl.s, 95);
    const onSoftL = Math.max(hsl.l - 2, 20);

    return {
      '--escola-primary': primaryColor,
      '--escola-secondary': secondaryColor,
      '--escola-primary-light': `${primaryColor}20`,
      '--escola-primary-lighter': `${primaryColor}10`,
      '--escola-primary-dark': `${primaryColor}dd`,
      '--escola-primary-darker': `${primaryColor}bb`,
      '--primary': `${hsl.h} ${hsl.s}% ${hsl.l}%`,
      '--primary-container': `${hsl.h} ${containerS}% ${containerL}%`,
      '--primary-soft': `${hsl.h} ${softS}% 95%`,
      '--on-primary-soft': `${hsl.h} ${hsl.s}% ${onSoftL}%`,
      '--ring': `${hsl.h} ${containerS}% ${containerL}%`,
    };
  };

  return {
    primaryColor,
    secondaryColor,
    getThemeStyles,
    getCSSVariables,
    config
  };
}; 