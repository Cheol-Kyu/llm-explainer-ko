import type { Page } from '@playwright/test';

/** 자체 오리진(localhost) 밖으로 나가는 요청을 모두 막고 기록한다(수용 기준 1). */
export async function blockExternal(page: Page): Promise<string[]> {
	const external: string[] = [];
	await page.context().route('**/*', (route) => {
		const u = new URL(route.request().url());
		if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.protocol === 'data:' || u.protocol === 'blob:')
			return route.continue();
		external.push(route.request().url());
		return route.abort();
	});
	return external;
}
