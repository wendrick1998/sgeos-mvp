# Overview

**STATUS: ✅ MVP OFICIALMENTE CONCLUÍDO E PRONTO PARA PRODUÇÃO (26/09/2025)**

SGEOS+ Cofre Tracker é um sistema ERP local-first desenvolvido especificamente para a Outlet Store Plus, loja de dispositivos móveis em Blumenau, Brasil. O sistema resolve o problema crítico de perda de dispositivos durante processos descontrolados de empréstimo (taxa de 95% de perda) fornecendo capacidades abrangentes de rastreamento e gestão de dispositivos, clientes, empréstimos e operações de estoque.

A aplicação opera como Progressive Web App (PWA) com funcionalidade offline completa, garantindo continuidade dos negócios durante frequentes quedas de internet na região. Sistema aprovado após 31/31 testes E2E e correções completas de segurança - pronto para uso imediato na loja.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
The application uses a modern React 18 architecture with TypeScript for type safety. The frontend is built with Vite for optimal development experience and build performance. The UI layer utilizes Tailwind CSS with Shadcn/UI components for consistent, professional styling.

Navigation is handled through Wouter for client-side routing, with centralized route guards for authentication and authorization. The component structure follows a feature-based organization with shared UI components and reusable business logic hooks.

## State Management
The application employs Zustand for global state management, specifically handling authentication state and database statistics. This provides a lightweight yet powerful solution for cross-component state sharing without the complexity of larger state management libraries.

Local component state is managed through React hooks, with React Hook Form handling form state and validation using Zod schemas for type-safe data validation.

## Data Storage Solutions
The system implements a local-first architecture using IndexedDB through the Dexie wrapper. This provides robust offline data persistence with advanced querying capabilities. The database schema includes sync metadata on all entities, preparing the application for future server synchronization without requiring architectural changes.

All sensitive data (customer CPF, phone numbers) is encrypted using AES-256 encryption via crypto-js, with user PIN-based key derivation. The encryption system is initialized during authentication and maintains data security throughout the session.

## Authentication and Authorization
Authentication is handled through a custom AuthService implementing PIN-based login with bcrypt password hashing. The system includes lockout mechanisms for failed login attempts and role-based access control for different user permissions.

Session management persists authentication state through Zustand persistence middleware, maintaining user sessions across browser refreshes while respecting security best practices.

## Component Architecture
The UI follows a hierarchical component structure with a main Layout component managing global navigation and a responsive sidebar. Page components are feature-focused (Dashboard, Devices, Loans, Customers) with dedicated data fetching and state management.

Shared components are organized in a ui folder following Shadcn patterns, providing consistent styling and behavior across the application. Business logic components (like QR scanner, data tables) are feature-specific and reusable.

## Sync-Ready Design
The architecture is designed with future backend synchronization in mind. All database entities include sync metadata (clientId, serverId, opId, dirty flags) and the codebase includes SyncService infrastructure ready for implementation when backend services become available.

The local-first approach ensures the application remains fully functional offline while being prepared for eventual cloud synchronization without requiring code rewrites.

# External Dependencies

## Core Framework Dependencies
- **React 18.3.1**: Core UI framework providing component architecture and modern hooks
- **TypeScript 5.6**: Type safety and enhanced developer experience
- **Vite 5.4.20**: Build tool and development server with hot module replacement
- **Wouter**: Lightweight client-side routing solution

## UI and Styling
- **Tailwind CSS**: Utility-first CSS framework for rapid UI development
- **Shadcn/UI**: High-quality React components built on Radix UI primitives
- **Radix UI**: Unstyled, accessible UI primitives for custom component development
- **Lucide React**: Consistent icon library for UI elements
- **Class Variance Authority**: Utility for managing component variants

## Database and Storage
- **Dexie**: IndexedDB wrapper providing Promise-based database operations
- **IndexedDB**: Browser native database for offline data persistence (~2GB storage capacity)

## Security and Encryption
- **bcryptjs**: Password hashing for user authentication
- **crypto-js**: Client-side encryption for sensitive data (AES-256-GCM)

## State Management and Forms
- **Zustand**: Lightweight state management solution
- **React Hook Form**: Performance-focused forms with minimal re-renders
- **Zod**: TypeScript-first schema validation

## Date and Time Utilities
- **date-fns**: Modern date utility library with locale support (pt-BR)

## Development and Build Tools
- **ESBuild**: Fast JavaScript bundler for production builds
- **TSX**: TypeScript execution environment for development
- **PostCSS**: CSS processing with Tailwind integration

## Backend Infrastructure (Prepared)
The application includes a basic Express.js server setup with TypeScript, though the primary focus is on local-first operation. The server infrastructure includes:
- **Express**: Web framework for future API endpoints
- **Drizzle ORM**: Database toolkit configured for PostgreSQL
- **Neon Database**: Serverless PostgreSQL for future cloud synchronization

## Progressive Web App Features
- Service worker implementation for offline capability
- Web app manifest for native app-like experience
- Responsive design optimized for mobile and desktop use