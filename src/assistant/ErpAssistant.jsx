// Demo build: the AI assistant in the ERP (workspace POSSIBLE_MIGRATION_PLAN.md, "Assistant only").
// The shared chat (./shared) with what is the ERP's own: the function's URL, the role's lookups, links and texts.
// Shown after login; not at all when VITE_ASSISTANT_URL isn't set (local builds).

import React from 'react';
import { useNavigate } from 'react-router-dom';
import AssistantChat from './shared/AssistantChat';
import { erpHelpPath, erpRole, runErpTool } from './erpTools';
import { useAppSelector } from '../hooks/redux';
import { getProfile } from '../store/selectors';
import i18n, { t } from '../i18n';

const ASSISTANT_URL = import.meta.env.VITE_ASSISTANT_URL;

/** Starter questions, by role (each answerable with that role's lookups and help); built when shown. */
const SUGGESTIONS = {
    admin: () => [t('Які квитанції клієнтів на розгляді?'), t('Що з виробництвом замовлення 4240?'), t('Кому з постачальників ми винні?')],
    accountant: () => [t('Які квитанції клієнтів на розгляді?'), t('Які платежі з виписки ще не прив’язані?'), t('Як прив’язати платіж до рахунку?')],
    storekeeper: () => [t('Скільки вовняних ковдр і де вони лежать?'), t('Які останні надходження?'), t('Як оформити надходження тканини?')],
    cutter: () => [t('Які мої замовлення на крійці?'), t('Як завершити крійку?'), t('Скільки рулонів сатину на складі?')],
    sewer: () => [t('Які замовлення чекають пошиття?'), t('Як завершити пошиття?'), t('Що бачить CRM, коли я шию комплект?')],
    packer: () => [t('Що зараз на пакуванні?'), t('Що буде в CRM, коли я запакую замовлення?'), t('Як завершити пакування?')],
};

const ErpAssistant = () => {
    const navigate = useNavigate();
    const { groups } = useAppSelector(getProfile);
    if (!ASSISTANT_URL) return null;
    const role = erpRole(groups);

    return (
        <AssistantChat
            url={ASSISTANT_URL}
            app="erp"
            role={role}
            lang={i18n.language === 'en' ? 'en' : 'uk'}
            t={t}
            runTool={(name, args) => runErpTool(name, args, role)}
            resolveLink={(link) => (typeof link?.path === 'string' ? link.path : erpHelpPath(link?.page))}
            navigate={navigate}
            subtitle={t('Платежі, виробництво, склад, ціни і як працює ERP')}
            suggestions={(SUGGESTIONS[role] ?? SUGGESTIONS.admin)()}
            storageKey="ego-demo:erp:assistantChat"
            // above the ERP's top bar (50), table scroll bars (60) and slide-out menu (62), under its popups (65+)
            style={{ '--assistant-accent': '#573971', '--assistant-z': 64, '--assistant-phone-bottom': '16px' }}
        />
    );
};

export default ErpAssistant;
