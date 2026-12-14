// The game links also work without the optional menu and map dialog.
(() => {
    const mast = document.querySelector('.mast');
    const menu = mast.querySelector('.toggle');
    const setMenu = open => {
        mast.classList.toggle('expanded', open);
        menu.setAttribute('aria-expanded', String(open));
    };
    menu.hidden = false;
    menu.addEventListener('click', event => {
        const open = !mast.classList.contains('expanded');
        setMenu(open);
        if (open && !event.detail) mast.querySelector('nav a').focus();
    });
    document.addEventListener('click', event => {
        if (!menu.contains(event.target) && mast.classList.contains('expanded')) setMenu(false);
    });
    mast.addEventListener('focusout', event => {
        if (!mast.contains(event.relatedTarget)) setMenu(false);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && mast.classList.contains('expanded')) {
            setMenu(false);
            menu.focus();
        }
    });
    const picker = document.querySelector('#maps');
    if (!picker?.showModal) return;
    const trigger = document.querySelector('[aria-controls="maps"]');
    trigger.hidden = false;
    trigger.addEventListener('click', () => picker.showModal());
    picker.addEventListener('click', event => {
        if (event.target !== picker) return;
        const rect = picker.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) picker.close();
    });
})();
