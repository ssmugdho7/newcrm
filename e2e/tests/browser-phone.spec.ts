import {test,expect} from '@playwright/test';
import {accounts,signIn,watchForCrashes} from './helpers';

test('browser phone persists across staff navigation and is absent from the customer portal',async({page})=>{
  const crashes=watchForCrashes(page);
  await signIn(page,'staff',accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const phone=page.getByRole('complementary',{name:'Browser phone'});
  await phone.getByRole('button',{name:'Browser phone',exact:true}).click();
  await expect(phone.getByRole('button',{name:'Enable browser phone'})).toBeVisible();
  await page.getByRole('navigation',{name:'Staff navigation'}).getByRole('link',{name:'Customers',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await expect(phone.getByRole('button',{name:'Enable browser phone'})).toBeVisible();
  const staff=await page.request.get('/admin/phone');
  expect(staff.headers()['permissions-policy']).toContain('microphone=(self)');
  expect(staff.headers()['content-security-policy']).toContain('wss://*.twilio.com');
  const portal=await page.request.get('/sign-in');
  expect(portal.headers()['permissions-policy']).toContain('microphone=()');
  await crashes.assertHealthy();
  await signIn(page,'customer',accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole('complementary',{name:'Browser phone'})).toHaveCount(0);
});
