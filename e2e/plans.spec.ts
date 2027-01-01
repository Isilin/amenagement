import { expect, test, type Page } from '@playwright/test';

const typePassword = async (page: Page, password: string) => {
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
};

/** The password of the local API (server/local.ts). */
const signIn = async (page: Page) => {
  await page.goto('/');
  await typePassword(page, 'amenagement');
  await expect(page.getByRole('heading', { name: 'Mes plans' })).toBeVisible();
};

test('only the password opens the app', async ({ page }) => {
  await page.goto('/');
  await typePassword(page, 'autre chose');
  await expect(page.getByRole('alert')).toHaveText('Mot de passe incorrect.');
  await typePassword(page, 'amenagement');
  await expect(page.getByRole('heading', { name: 'Mes plans' })).toBeVisible();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Mot de passe')).toBeVisible();
});

const openNewPlan = async (page: Page) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Nouveau plan', exact: true }).click();
  await expect(page.getByRole('img', { name: /^Plan vu/ })).toBeVisible();
};

const saved = (page: Page) =>
  expect(page.getByText('Enregistré', { exact: true })).toBeVisible();

test('furniture added to a plan is still there after a reload', async ({
  page,
}) => {
  await openNewPlan(page);
  await page.getByRole('button', { name: /^Fauteuil/ }).click();
  await expect(page.getByText(/^Fauteuil : ajouté dans/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Annuler (Ctrl+Z)' }),
  ).toBeEnabled();
  await expect(page.getByText('Modifications en cours…')).toBeVisible();
  await saved(page);

  await page.reload();
  await page.getByRole('tab', { name: 'Analyse' }).click();
  await expect(page.getByText('sur 100')).toBeVisible();
});

test('a room is drawn, measured, then undone', async ({ page }) => {
  await openNewPlan(page);
  const plan = page.getByRole('img', { name: /^Plan vu/ });
  // Room to draw beside the first one.
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(0, 0);
    await plan.hover();
    await page.mouse.wheel(0, 120);
  }
  await page.getByRole('button', { name: 'Pièce', exact: true }).click();
  const box = (await plan.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 90);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 120, { steps: 3 });
  await page.mouse.move(box.x + 100, box.y + 170, { steps: 3 });
  await page.mouse.up();

  const name = page.getByRole('textbox', { name: 'Nom de la pièce' });
  await expect(name).toHaveValue(/^Pièce \d$/);
  const top = page.getByRole('textbox', { name: 'Mur du haut' });
  await top.fill('321');
  await top.press('Enter');
  await expect(top).toHaveValue('321');
  await expect(page.getByRole('textbox', { name: 'Mur du bas' })).toHaveValue(
    '321',
  );

  await page.getByRole('button', { name: 'Annuler (Ctrl+Z)' }).click();
  await expect(top).not.toHaveValue('321');
  await page.getByRole('button', { name: 'Annuler (Ctrl+Z)' }).click();
  await expect(name).toBeHidden();
});

test('the 3D view is drawn', async ({ page }) => {
  await openNewPlan(page);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'Vue du logement en 3D' }),
  ).toBeVisible();
});

test('a plan is deleted once confirmed', async ({ page }) => {
  await openNewPlan(page);
  const name = `À supprimer ${Date.now()}`;
  const field = page.getByRole('textbox', { name: 'Nom du plan' });
  await field.fill(name);
  await field.press('Enter');
  await saved(page);
  await page.getByRole('link', { name: 'Tous les plans' }).click();
  await page.getByRole('button', { name: `Actions pour ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Supprimer' })
    .click();
  await expect(page.getByText(name, { exact: true })).toBeHidden();
});
