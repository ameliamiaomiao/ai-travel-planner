(function () {
    'use strict';
    function tx(s){var I=window.GoNowI18n;return I&&I.lang==='zh-Hans'?I.phrase(s):s;}

    /* Future backend integration:
       POST answers to /api/plan. Validate the response against the plan schema
       and attach provenance. Keep API keys server-side. This local prototype
       makes no network requests and claims no live inventory.
    */
    function matchesCuratedDemo(answers) {
        // Both new demo interests and migrated legacy demo interests match.
        var styles = JSON.stringify(window.GoNowStyles.normalize(answers.styles).sort());
        var expected = {
            origin: 'Los Angeles (LAX)',
            start: '2026-11-25',
            end: '2026-11-29',
            who: 'couple',
            stay: 'The Kahala Hotel & Resort',
            pace: 'Moderate',
            budget: 6000,
            mustdos: 'Diamond Head, Kualoa Ranch, intro dive, parasailing, birthday dinner 11/26 7:30 PM, Black Friday shopping'
        };
        var ages = (Array.isArray(answers.ages)?answers.ages:[]).filter(function(x){return (typeof x==='number'||typeof x==='string')&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=110;}).map(Number).sort(function (a, b) {
            return a - b;
        });
        return Object.keys(expected).every(function (key) {
            return answers[key] === expected[key];
        }) && !answers.flexible && answers.personal && answers.includeFlights !== false
            && JSON.stringify(ages) === '[18,19]'
            && (styles === '["hotel","scenic"]' || styles === '["scenic"]')
            && !(answers.foodLoves || []).length; // Dietary checks adapt cards without replacing the curated itinerary.
    }

    window.AI = {
        generatePlan: function (answers, opts) {
            answers = Object.assign({}, answers, {styles: window.GoNowStyles.normalize(answers.styles)});
            return new Promise(function (resolve) {
                setTimeout(function () {
                    var destination = Engine.matchDestination(answers.destination);
                    var curated = destination.id === 'oahu' && !answers.templateOahu;
                    var plan = curated
                        ? JSON.parse(JSON.stringify(OAHU_SAMPLE))
                        : Engine.buildTemplatePlan(answers, destination);
                    if (curated) plan.curatedMismatch = !matchesCuratedDemo(answers);
                    if (curated && plan.curatedMismatch && window.GoNowBudget && !GoNowBudget.wantsFineDining(answers) && !GoNowBudget.fits({price:'$$$$', name:'La Mer', meals:['dinner']}, answers)) {
                        plan.days.forEach(function (day) {
                            day.items.forEach(function (item) {
                                if (!/la mer|senia/i.test(item.title || '') || GoNowBudget.explicit(answers, item)) return;
                                item.title = /dinner/i.test(item.title) ? tx('Casual dinner near your hotel') : tx('Casual meal near your hotel');
                                item.desc = 'A casual spot picked to fit your budget. Check the menu and the price before you go.';
                                item.price = '$';
                                item.locked = false;
                                item.booked = false;
                                item.bookable = false;
                            });
                        });
                    }
                    plan.meta = Engine.dateRange(
                        plan.start || plan.days[0].date,
                        plan.end || plan.days[plan.days.length - 1].date
                    ) + ' · ' + plan.days.length + ' days · ' + (curated
                        ? 'Couple · Ages 18 & 19'
                        : (answers.who || 'Travelers').replace(/^./,function(c){return c.toUpperCase();}) + ' · Ages ' + (answers.ages || []).join(' & '));
                    // Safety guidance for the fixed demo must reflect its fixed travelers.
                    resolve(Engine.applyAgeRules(plan, curated
                        ? Object.assign({}, answers, { ages: [18, 19] })
                        : answers));
                }, matchMedia('(prefers-reduced-motion: reduce)').matches || (opts && opts.fast) || new URLSearchParams(location.search).get('fast') === '1' ? 0 : 1500);
            });
        },
        recommendDestinations: function (answers) {
            // Future: server-side tools with schema validation and no client keys.
            return Promise.resolve(Engine.recommend(answers));
        }
    };
}());
