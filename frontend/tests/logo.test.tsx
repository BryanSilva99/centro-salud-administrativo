import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Logo } from '../src/shared/ui/Logo';

it('identifica la marca sola y evita duplicar su nombre cuando acompaña al texto', () => {
  const { rerender } = render(<Logo />);
  expect(screen.getByRole('img', { name: 'Centro de Salud' })).toHaveAttribute('focusable', 'false');

  rerender(<a href="/"><Logo decorative /><span>Centro de Salud</span></a>);
  expect(screen.getByRole('link', { name: 'Centro de Salud' })).toBeVisible();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
});
